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
// 6. Enumeracao fail-closed de todo acesso a env: literal com aspas,
//    crase sem interpolacao ou chave minuscula conta como leitura e
//    precisa estar na allowlist; argumento nao-literal (concatenacao,
//    interpolacao, expressao), Deno.env.toObject()/set/delete, alias
//    `const env = Deno.env` e arquivo .js/.mjs/.cjs/.tsx com leitura
//    reprovam nomeados — nada passa por nao casar o padrao antigo.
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

// Todo acesso a Deno.env, com espacos/quebras entre tokens: o metodo
// decide o veredito, nao o formato que o autor escolheu escrever.
const ENV_ACCESS = /\bDeno\s*\.\s*env\b(?:\s*\.\s*([A-Za-z_$][\w$]*))?/g;
const HELPER_CALL = /\b(getRequiredEnv|envOrDefault)\s*\(/g;
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".mjs", ".cjs"];

// Classifica o primeiro argumento a partir do indice logo apos "(":
// literal simples (aspas ou crase sem interpolacao) seguido de ")" ou
// "," vira chave; identificador sozinho vira leitura dinamica; qualquer
// outra forma (concatenacao, interpolacao, expressao) e dinamica tambem.
function classifyEnvArgument(content, start) {
  let i = start;
  while (i < content.length && /\s/.test(content[i])) i += 1;
  const quote = content[i];
  if (quote === "'" || quote === '"' || quote === "`") {
    const end = content.indexOf(quote, i + 1);
    if (end === -1) return { dynamic: true };
    const literal = content.slice(i + 1, end);
    if (
      literal.includes("\\") ||
      literal.includes("\n") ||
      literal.includes("${")
    ) {
      return { dynamic: true };
    }
    let j = end + 1;
    while (j < content.length && /\s/.test(content[j])) j += 1;
    if (content[j] === ")" || content[j] === ",") return { key: literal };
    return { dynamic: true };
  }
  const identifier = /^[A-Za-z_$][\w$]*/.exec(content.slice(i));
  if (identifier) {
    let j = i + identifier[0].length;
    while (j < content.length && /\s/.test(content[j])) j += 1;
    if (content[j] === ")") return { identifier: identifier[0] };
  }
  return { dynamic: true };
}

function listSourceFiles(dir, root, violations) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    violations.push(
      `${relative(root, dir).split("\\").join("/")}: diretorio de Edge Functions nao legivel`,
    );
    return out;
  }
  for (const entry of entries) {
    const path = join(dir, entry);
    let stat;
    try {
      stat = statSync(path);
    } catch {
      violations.push(
        `${relative(root, path).split("\\").join("/")}: arquivo nao legivel em supabase/functions`,
      );
      continue;
    }
    if (stat.isDirectory()) {
      if (entry !== "__tests__" && entry !== "node_modules") {
        out.push(...listSourceFiles(path, root, violations));
      }
    } else if (SOURCE_EXTENSIONS.some((ext) => entry.endsWith(ext))) {
      out.push(path);
    }
  }
  return out;
}

export function collectServerEnvReads(root) {
  const used = new Map(); // chave -> Set<arquivo>
  const violations = [];
  const functionsDir = join(root, "supabase", "functions");
  const recordKey = (key, rel) => {
    if (!used.has(key)) used.set(key, new Set());
    used.get(key).add(rel);
  };
  const classifyCall = (content, argStart, rel, label) => {
    const arg = classifyEnvArgument(content, argStart);
    if (arg.key !== undefined) {
      recordKey(arg.key, rel);
    } else if (
      arg.identifier &&
      label === "Deno.env.get" &&
      APPROVED_DYNAMIC_SITES.has(`${rel}:${arg.identifier}`)
    ) {
      // Site aprovado: helper/seletor, literais conferidos a parte.
    } else if (arg.identifier) {
      violations.push(
        `${rel}: leitura dinamica Deno.env.get(${arg.identifier}) fora dos sites aprovados`,
      );
    } else {
      violations.push(
        `${rel}: leitura dinamica ${label}(...) com argumento nao-literal fora dos sites aprovados`,
      );
    }
  };
  for (const file of listSourceFiles(functionsDir, root, violations)) {
    const rel = relative(root, file).split("\\").join("/");
    let content;
    try {
      content = readFileSync(file, "utf8");
    } catch {
      violations.push(`${rel}: arquivo nao legivel em supabase/functions`);
      continue;
    }
    for (const match of content.matchAll(ENV_ACCESS)) {
      const method = match[1];
      if (method === "get" || method === "has") {
        const openParen = /^\s*\(/.exec(
          content.slice(match.index + match[0].length),
        );
        if (!openParen) {
          violations.push(
            `${rel}: Deno.env.${method} sem chamada direta (alias fora da allowlist)`,
          );
          continue;
        }
        classifyCall(
          content,
          match.index + match[0].length + openParen[0].length,
          rel,
          "Deno.env.get",
        );
      } else if (method === undefined) {
        violations.push(
          `${rel}: Deno.env sem metodo get/has (alias ou dump fora da allowlist)`,
        );
      } else {
        violations.push(
          `${rel}: Deno.env.${method} proibido em Edge Function (fora da allowlist server)`,
        );
      }
    }
    for (const match of content.matchAll(HELPER_CALL)) {
      // Definicao do helper nao e leitura: `function getRequiredEnv(`.
      if (/function\s*$/.test(content.slice(0, match.index))) continue;
      classifyCall(
        content,
        match.index + match[0].length,
        rel,
        match[1],
      );
    }
    if (/\bprocess\s*\.\s*env\b/.test(content)) {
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

  const readOrViolation = (path, label) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      violations.push(`${label}: arquivo nao legivel (gate sem a fonte)`);
      return "";
    }
  };
  const checklist = readOrViolation(
    join(root, "docs", "09-reference", "EDGE_FUNCTION_SECRETS.md"),
    "docs/09-reference/EDGE_FUNCTION_SECRETS.md",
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
      [...readOrViolation(join(root, name), name).matchAll(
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
