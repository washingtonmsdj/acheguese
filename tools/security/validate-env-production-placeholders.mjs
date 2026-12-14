#!/usr/bin/env node
// Gate: .env.production é config pública versionada (flags VITE_* lidas pelo
// build). .gitignore não protege arquivo rastreado, então este gate reprova
// qualquer segredo não-placeholder preenchido nele. Nunca imprime valores.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const FORBIDDEN_VALUE_PATTERNS = [
  { id: "jwt", regex: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { id: "supabase-secret-key", regex: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { id: "postgres-url-com-senha", regex: /postgres(?:ql)?:\/\/[^:\s/]+:[^@\s/]+@/ },
  { id: "service-role", regex: /service_role/i },
  { id: "private-key", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { id: "stripe-live", regex: /sk_live_[A-Za-z0-9]{10,}/ },
  { id: "github-token", regex: /gh[pousr]_[A-Za-z0-9]{20,}/ },
  { id: "aws-access-key", regex: /AKIA[0-9A-Z]{16}/ },
  { id: "slack-token", regex: /xox[baprs]-[A-Za-z0-9-]{10,}/ },
];

const SENSITIVE_KEY = /(SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE|SERVICE_ROLE|DATABASE_URL|DB_URL|API_KEY|ACCESS_KEY|CREDENTIAL)/;
// Chaves públicas de browser, restritas por origem no provider.
const PUBLIC_BROWSER_KEY = /^VITE_.*(PUBLISHABLE_KEY|SITE_KEY|MAPS_API_KEY|ADSENSE_CLIENT_ID)$/;

export function isPlaceholderValue(value) {
  const v = value.trim().replace(/^["']|["']$/g, "");
  return (
    v === "" ||
    /^your[_-]/i.test(v) ||
    /placeholder/i.test(v) ||
    /example/i.test(v) ||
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
    const value = rawValue.trim().replace(/^["']|["']$/g, "");
    for (const { id, regex } of FORBIDDEN_VALUE_PATTERNS) {
      if (regex.test(value) && !isPlaceholderValue(value)) {
        violations.push({ line: index + 1, key, reason: `valor casa padrao proibido: ${id}` });
      }
    }
    const sensitive =
      SENSITIVE_KEY.test(key) && !PUBLIC_BROWSER_KEY.test(key);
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
  const path = process.argv[2] ?? ".env.production";
  let content;
  try {
    content = readFileSync(path, "utf8");
  } catch {
    console.error(`FAIL: nao foi possivel ler ${path}`);
    process.exit(1);
  }
  const violations = validateEnvProduction(content);
  if (violations.length > 0) {
    console.error(`FAIL: ${path} contem segredo nao-placeholder (valores omitidos):`);
    for (const v of violations) {
      console.error(`  linha ${v.line}${v.key ? ` ${v.key}` : ""}: ${v.reason}`);
    }
    process.exit(1);
  }
  console.log(`PASS: ${path} sem segredo nao-placeholder.`);
}
