#!/usr/bin/env node
// Gate: todo arquivo .env* versionado é config pública (flags VITE_* lidas
// pelo build, exemplos copiados para .env.local). .gitignore não protege
// arquivo rastreado, então este gate reprova qualquer segredo
// não-placeholder preenchido em qualquer um deles. Nunca imprime valores.
//
// SSOT da cobertura: VERSIONED_ENV_FILES. Sem argumentos o gate valida a
// lista inteira e arquivo listado ausente reprova (remover/renomear env
// versionado exige atualizar a lista no mesmo commit); o teste do gate
// confere a lista contra `git ls-files`, então env novo rastreado fora da
// lista também reprova. Com argumentos, valida só os caminhos dados.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const VERSIONED_ENV_FILES = [
  ".env",
  ".env.production",
  ".env.example",
  ".env.local.example",
  ".env.e2e.network.example",
  ".env.remote.example",
  "supabase/functions/territory-ai-content/.env.example",
];

const FORBIDDEN_VALUE_PATTERNS = [
  { id: "jwt", regex: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { id: "supabase-secret-key", regex: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  // Qualquer scheme com credencial embutida (postgres, redis, https, amqp...),
  // incluindo a forma sem usuario (redis://:senha@host).
  { id: "url-com-credencial", regex: /[a-z][a-z0-9+.-]*:\/\/(?:[^:\s/@]+)?:[^@\s/]+@/i },
  { id: "service-role", regex: /service_role/i },
  { id: "private-key", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { id: "stripe-live", regex: /sk_live_[A-Za-z0-9]{10,}/ },
  { id: "github-token", regex: /gh[pousr]_[A-Za-z0-9]{20,}/ },
  { id: "aws-access-key", regex: /AKIA[0-9A-Z]{16}/ },
  { id: "slack-token", regex: /xox[baprs]-[A-Za-z0-9-]{10,}/ },
];

// Case-insensitive: chave minuscula tambem e lida por parte do tooling.
// _KEY generico cobre SIGNING_KEY/ENCRYPTION_KEY/SESSION_KEY; SERVICE_ACCOUNT
// cobre o JSON de credencial do Firebase presente no proprio arquivo.
const SENSITIVE_KEY =
  /(SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE|SERVICE_ROLE|SERVICE_ACCOUNT|DATABASE_URL|DB_URL|CREDENTIAL|SIGNING|ENCRYPTION|_KEY$|_KEY_)/i;
// Chaves públicas de browser, restritas por origem no provider, e chave
// publica por desenho (ex.: VAPID_PUBLIC_KEY).
const PUBLIC_BROWSER_KEY = /^VITE_.*(PUBLISHABLE_KEY|SITE_KEY|MAPS_API_KEY|ADSENSE_CLIENT_ID)$/i;
const PUBLIC_KEY = /PUBLIC_KEY$/i;

export function isPlaceholderValue(value) {
  const v = value.trim().replace(/^["']|["']$/g, "");
  return (
    v === "" ||
    /^your[_-]/i.test(v) ||
    // Placeholder precisa ser palavra delimitada: substring solta dentro de
    // um segredo real com a palavra no meio nao desculpa o valor.
    /(^|[_-])(placeholder|example)([_-]|$)/i.test(v) ||
    /^change[_-]?me$/i.test(v) ||
    /^x{3,}$/i.test(v) ||
    /^<[^>]+>$/.test(v) ||
    /^\[.*\]$/.test(v) ||
    /^sb_(secret|publishable)_your/i.test(v)
  );
}

export function validateEnvProduction(content) {
  const violations = [];
  content.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) return;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) {
      violations.push({ line: index + 1, key: null, reason: "linha nao parseavel como KEY=VALUE" });
      return;
    }
    const [, key, rawValue] = match;
    // Comentario inline de valor nao-citado nao faz parte do valor: sem
    // remover, "segredo # placeholder" passava como placeholder.
    const unquoted = rawValue.trim();
    const withoutComment = /^["']/.test(unquoted)
      ? unquoted
      : unquoted.replace(/\s+#.*$/, "");
    const value = withoutComment.trim().replace(/^["']|["']$/g, "");
    for (const { id, regex } of FORBIDDEN_VALUE_PATTERNS) {
      // Padrao proibido nao e desculpado por parecer placeholder: placeholder
      // legitimo nao casa formato de segredo real.
      if (regex.test(value)) {
        violations.push({ line: index + 1, key, reason: `valor casa padrao proibido: ${id}` });
      }
    }
    const sensitive =
      SENSITIVE_KEY.test(key) &&
      !PUBLIC_BROWSER_KEY.test(key) &&
      !PUBLIC_KEY.test(key);
    if (sensitive && !isPlaceholderValue(value)) {
      violations.push({
        line: index + 1,
        key,
        reason: "chave sensivel preenchida; use secret store do provider ou .env.local",
      });
    }
  });
  return violations;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.argv.slice(2);
  const targets = paths.length > 0 ? paths : VERSIONED_ENV_FILES;
  let failed = false;
  for (const path of targets) {
    let content;
    try {
      content = readFileSync(path, "utf8");
    } catch {
      console.error(`FAIL: nao foi possivel ler ${path}`);
      failed = true;
      continue;
    }
    const violations = validateEnvProduction(content);
    if (violations.length > 0) {
      failed = true;
      console.error(`FAIL: ${path} contem segredo nao-placeholder (valores omitidos):`);
      for (const v of violations) {
        console.error(`  linha ${v.line}${v.key ? ` ${v.key}` : ""}: ${v.reason}`);
      }
    } else {
      console.log(`PASS: ${path} sem segredo nao-placeholder.`);
    }
  }
  if (failed) process.exit(1);
}
