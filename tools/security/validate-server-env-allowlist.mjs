#!/usr/bin/env node
// Gate allowlist de env server (Edge Functions).
//
// Problema: nada impedia uma Edge Function ler uma env nova sem ela entrar
// no checklist canonico (docs/09-reference/EDGE_FUNCTION_SECRETS.md) nem no
// template (.env.example) — drift silencioso entre codigo, doc e deploy.
// Auditoria 2026-12-14 achou 8 chaves lidas e nao documentadas
// (MOBILITY_ROUTING_BASE_URL, RESEND_WEBHOOK_SECRET, TURNSTILE_SECRET_KEY,
// SUPABASE_SECRET_KEY(S), CACHE_DEBUG e os rollouts).
//
// Regras (fail-closed):
// 1. Toda leitura literal de env em supabase/functions/** precisa estar na
//    allowlist abaixo, com categoria declarada.
// 2. Entrada da allowlist sem leitura no codigo reprova (stale nao fica).
// 3. Chave nao-runtime precisa constar no checklist (palavra inteira, nao
//    substring de outra chave) e nos dois templates (.env.example e
//    .env.local.example),
//    salvo isencao explicita com motivo (injetada pela plataforma).
// 4. Leitura dinamica Deno.env.get(variavel) so nos sites aprovados
//    (definicoes dos helpers e o seletor genderKey do tryon).
// 5. VITE_* e process.env sao proibidos em Edge Function (browser/Node).
//
// Uso: node tools/security/validate-server-env-allowlist.mjs [raizDoRepo]

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

// categoria: runtime (injetada) | secret | config | rollout
export const SERVER_ENV_ALLOWLIST = Object.freeze({
  // Injetadas pela plataforma Supabase/Deno; nao sao segredo do projeto.
  DENO_ENV: "runtime",
  NODE_ENV: "runtime",
  SUPABASE_URL: "runtime",
  SUPABASE_ANON_KEY: "runtime",
  SUPABASE_SERVICE_ROLE_KEY: "runtime",
  SUPABASE_SECRET_KEY: "runtime",
  SUPABASE_SECRET_KEYS: "runtime",
  // Segredos reais: valor so em Supabase secrets, nunca commitado.
  CRON_SECRET: "secret",
  FIREBASE_SERVICE_ACCOUNT: "secret",
  LOVABLE_API_KEY: "secret",
  REPLICATE_API_TOKEN: "secret",
  RESEND_API_KEY: "secret",
  RESEND_WEBHOOK_SECRET: "secret",
  STRIPE_SECRET_KEY: "secret",
  STRIPE_WEBHOOK_SECRET: "secret",
  TURNSTILE_SECRET_KEY: "secret",
  // Config nao-secreta server-side.
  ALLOWED_ORIGINS: "config",
  ALLOWED_REDIRECT_DOMAINS: "config",
  BASE_URL: "config",
  CACHE_DEBUG: "config",
  EMAIL_FROM_DOMAIN: "config",
  EMAIL_FROM_NAME: "config",
  FIREBASE_PROJECT_ID: "config",
  FROM_EMAIL: "config",
  MOBILITY_ROUTING_BASE_URL: "config",
  NOMINATIM_ACCEPT_LANGUAGE: "config",
  NOMINATIM_BASE_URL: "config",
  NOMINATIM_DEFAULT_ADDRESSDETAILS: "config",
  NOMINATIM_DEFAULT_COUNTRY: "config",
  NOMINATIM_DEFAULT_COUNTRY_CODES: "config",
  NOMINATIM_DEFAULT_FORMAT: "config",
  NOMINATIM_DEFAULT_LIMIT: "config",
  NOMINATIM_USER_AGENT: "config",
  TRYON_REPLICATE_HUMAN_IMAGE_FEMALE_URL: "config",
  TRYON_REPLICATE_HUMAN_IMAGE_MALE_URL: "config",
  TRYON_REPLICATE_HUMAN_IMAGE_NEUTRAL_URL: "config",
  TRYON_REPLICATE_HUMAN_IMAGE_URL: "config",
  TRYON_REPLICATE_MODEL_VERSION: "config",
  VAPID_PUBLIC_KEY: "config",
  // Controles de rollout server-side (default desligado).
  BILLING_CHECKOUT_ROLLOUT_ENABLED: "rollout",
  TRYON_ROLLOUT_ENABLED: "rollout",
});

// Isentas de checklist/template: a plataforma injeta, o projeto nao define.
const PLATFORM_INJECTED = new Set([
  "DENO_ENV",
  "NODE_ENV",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SECRET_KEYS",
]);

// Sites aprovados de leitura dinamica: definicao dos helpers compartilhados
// e o seletor de chave por genero do tryon (literais conferidos abaixo).
const APPROVED_DYNAMIC_SITES = new Set([
  "supabase/functions/_shared/security.ts:name",
  "supabase/functions/nominatim-proxy/index.ts:name",
  "supabase/functions/tryon-generate/index.ts:genderKey",
]);

const DYNAMIC_LITERAL_KEYS = [
  "TRYON_REPLICATE_HUMAN_IMAGE_MALE_URL",
  "TRYON_REPLICATE_HUMAN_IMAGE_FEMALE_URL",
  "TRYON_REPLICATE_HUMAN_IMAGE_NEUTRAL_URL",
];

const READ_LITERAL =
  /(?:Deno\.env\.(?:get|has)|getRequiredEnv|envOrDefault)\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g;
const READ_DYNAMIC = /Deno\.env\.(?:get|has)\(\s*([A-Za-z_$][\w$]*)\s*\)/g;

function listTsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (entry !== "__tests__" && entry !== "node_modules") {
        out.push(...listTsFiles(path));
      }
    } else if (entry.endsWith(".ts")) {
      out.push(path);
    }
  }
  return out;
}

export function collectServerEnvReads(root) {
  const used = new Map(); // chave -> Set<arquivo>
  const violations = [];
  const functionsDir = join(root, "supabase", "functions");
  for (const file of listTsFiles(functionsDir)) {
    const rel = relative(root, file).split("\\").join("/");
    const content = readFileSync(file, "utf8");
    for (const match of content.matchAll(READ_LITERAL)) {
      const key = match[1];
      if (!used.has(key)) used.set(key, new Set());
      used.get(key).add(rel);
    }
    for (const match of content.matchAll(READ_DYNAMIC)) {
      if (!APPROVED_DYNAMIC_SITES.has(`${rel}:${match[1]}`)) {
        violations.push(
          `${rel}: leitura dinamica Deno.env.get(${match[1]}) fora dos sites aprovados`,
        );
      }
    }
    if (/\bprocess\.env\b/.test(content)) {
      violations.push(`${rel}: process.env proibido em Edge Function`);
    }
  }
  // Chaves dinamicas do tryon: o literal precisa existir no seletor.
  const tryonPath = join(functionsDir, "tryon-generate", "index.ts");
  let tryonContent = "";
  try {
    tryonContent = readFileSync(tryonPath, "utf8");
  } catch {
    // fixture de teste pode nao ter a funcao; literais so contam se presentes
  }
  for (const key of DYNAMIC_LITERAL_KEYS) {
    if (tryonContent.includes(`"${key}"`) || tryonContent.includes(`'${key}'`)) {
      if (!used.has(key)) used.set(key, new Set());
      used.get(key).add("supabase/functions/tryon-generate/index.ts");
    }
  }
  return { used, violations };
}

export function validateServerEnvAllowlist(root) {
  const { used, violations } = collectServerEnvReads(root);
  const allowlist = new Set(Object.keys(SERVER_ENV_ALLOWLIST));

  for (const [key, files] of used) {
    if (key.startsWith("VITE_")) {
      violations.push(`${key}: chave de browser lida no server (${[...files][0]})`);
    } else if (!allowlist.has(key)) {
      violations.push(
        `${key}: lida em ${[...files][0]} mas fora da allowlist server`,
      );
    }
  }
  for (const key of allowlist) {
    if (!used.has(key)) {
      violations.push(`${key}: na allowlist sem leitura no codigo (stale)`);
    }
  }

  const checklist = readFileSync(
    join(root, "docs", "09-reference", "EDGE_FUNCTION_SECRETS.md"),
    "utf8",
  );
  // Palavra inteira: BASE_URL nao pode passar so porque
  // MOBILITY_ROUTING_BASE_URL consta no checklist.
  const checklistKeys = new Set(
    [...checklist.matchAll(/(?<![A-Z0-9_])([A-Z][A-Z0-9_]*)(?![A-Z0-9_])/g)].map(
      (m) => m[1],
    ),
  );
  const templates = [".env.example", ".env.local.example"].map((name) => ({
    name,
    keys: new Set(
      [...readFileSync(join(root, name), "utf8").matchAll(
        /^([A-Z][A-Z0-9_]*)=/gm,
      )].map((m) => m[1]),
    ),
  }));
  for (const key of allowlist) {
    if (PLATFORM_INJECTED.has(key)) continue;
    if (!checklistKeys.has(key)) {
      violations.push(`${key}: fora do checklist EDGE_FUNCTION_SECRETS.md`);
    }
    for (const template of templates) {
      if (!template.keys.has(key)) {
        violations.push(`${key}: fora do template ${template.name}`);
      }
    }
  }
  return { used, violations };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? process.cwd();
  const { used, violations } = validateServerEnvAllowlist(root);
  if (violations.length > 0) {
    console.error("FAIL: allowlist de env server divergente:");
    for (const v of violations.sort()) console.error(`  ${v}`);
    process.exit(1);
  }
  console.log(
    `PASS: ${used.size} chaves de env server na allowlist, checklist e templates alinhados.`,
  );
}
