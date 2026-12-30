#!/usr/bin/env node

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SECURITY_DOMAINS,
  SECURITY_HEADERS,
  TURNSTILE_CLIENT_CONFIG,
} from "../../src/shared/config/security.config";
import {
  extractScriptTags,
  isExecutableScriptType,
  parseCsp,
  validateCspHeaderScope,
  validateIndexHtmlExecutionSurface,
  validateProductionCspHardening,
  validateTurnstileCspContract,
  type CspHeaderEntry,
} from "./csp-contract";

// Raiz derivada deste arquivo, nunca do cwd: rodar de uma subpasta validava
// a árvore errada (ou quebrava). Arg opcional é só para fixture de teste.
const args = process.argv.slice(2);
if (args.length > 1) {
  console.error("Uso: validate-csp.ts [raiz-do-projeto]");
  process.exit(2);
}
const root =
  args[0] ??
  resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const indexPath = resolve(root, "index.html");
const vercelPath = resolve(root, "vercel.json");
const errors: string[] = [];

function readRequired(path: string, label: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    errors.push(`${label} ausente ou ilegível: ${path}`);
    return "";
  }
}

function sha256Source(body: string): string {
  return `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`;
}

function sourceAllowsUrl(source: string, rawUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }

  if (!source.startsWith("http://") && !source.startsWith("https://"))
    return false;

  const wildcard = source.match(/^(https?):\/\/\*\.([^/:]+)(?::(\d+))?$/i);
  if (wildcard) {
    const [, protocol, parentHost, port] = wildcard;
    return (
      url.protocol === `${protocol}:` &&
      url.hostname.endsWith(`.${parentHost}`) &&
      (!port || url.port === port)
    );
  }

  try {
    return new URL(source).origin === url.origin;
  } catch {
    return false;
  }
}

/**
 * Normaliza o src como o parser de URL do navegador: remove tab/LF/CR,
 * apara C0/espaço e trata "\" como "/" em URLs especiais. Sem isso,
 * "\\evil.example/x.js" ou " https://evil.example" escapavam da
 * classificação same-origin vs. externo.
 */
function normalizeScriptSrc(src: string): string {
  return src
    .replace(/[\t\n\r]/g, "")
    .replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "")
    .replace(/\\/g, "/");
}

function localScriptPath(pathname: string): string {
  return pathname.startsWith("/src/")
    ? resolve(root, pathname.slice(1))
    : resolve(root, "public", pathname.slice(1));
}

const html = readRequired(indexPath, "index.html");
let vercelConfig: { headers?: CspHeaderEntry[] } = {};
const vercelRaw = readRequired(vercelPath, "vercel.json");
if (vercelRaw) {
  try {
    vercelConfig = JSON.parse(vercelRaw) as typeof vercelConfig;
  } catch {
    errors.push("vercel.json não é JSON válido");
  }
}

// Escopo do header (bloco global, sem has/missing) é do hardening da 299B.
errors.push(...validateCspHeaderScope(vercelConfig.headers ?? []));

const cspHeaders = (vercelConfig.headers ?? [])
  .flatMap((entry) => entry.headers ?? [])
  .filter((header) => header.key?.toLowerCase() === "content-security-policy");

if (cspHeaders.length !== 1 || !cspHeaders[0]?.value) {
  errors.push(
    `vercel.json deve conter exatamente um header Content-Security-Policy; encontrados: ${cspHeaders.length}`,
  );
}

const deployedCsp = cspHeaders[0]?.value ?? "";
const ssotCsp = SECURITY_HEADERS["Content-Security-Policy"];
const turnstileWidgetPath = resolve(
  root,
  "src/shared/components/security/TurnstileWidget.tsx",
);
const turnstileWidgetSource = existsSync(turnstileWidgetPath)
  ? readFileSync(turnstileWidgetPath, "utf8")
  : "";

if (!turnstileWidgetSource) {
  errors.push("TurnstileWidget.tsx ausente ou vazio");
}

errors.push(
  ...validateTurnstileCspContract({
    deployedCsp,
    ssotCsp,
    turnstileOrigin: SECURITY_DOMAINS.CLOUDFLARE_TURNSTILE.url,
    turnstileScriptUrl: TURNSTILE_CLIENT_CONFIG.scriptUrl,
    widgetSource: turnstileWidgetSource,
  }),
);

errors.push(...validateProductionCspHardening(deployedCsp));

// Elementos <script> são governados por script-src-elem quando presente;
// hashes/autorização olham a diretiva efetiva, não só script-src.
const directives = parseCsp(deployedCsp);
const scriptSources =
  directives.get("script-src-elem") ??
  directives.get("script-src") ??
  directives.get("default-src") ??
  [];

const scriptTags = extractScriptTags(html);
for (const script of scriptTags) {
  if (!script.closed) {
    errors.push(
      "tag <script> sem fechamento no index.html (o navegador executa até o fim do arquivo)",
    );
  }
}
const inlineScripts = scriptTags.filter(
  (script) =>
    !script.src &&
    isExecutableScriptType(script.type) &&
    script.body.trim().length > 0,
);
const inlineHashes = new Set(
  inlineScripts.map((script) => sha256Source(script.body)),
);
const configuredHashes = new Set(
  scriptSources.filter((source) => /^'sha256-[A-Za-z0-9+/]+=*'$/.test(source)),
);

for (const hash of inlineHashes) {
  if (!configuredHashes.has(hash))
    errors.push(`script inline sem hash CSP correspondente: ${hash}`);
}

for (const hash of configuredHashes) {
  if (!inlineHashes.has(hash))
    errors.push(
      `hash CSP obsoleto ou sem script inline correspondente: ${hash}`,
    );
}

errors.push(...validateIndexHtmlExecutionSurface(html));

const dynamicExternalUrls = new Set<string>();
for (const script of scriptTags.filter((entry) => entry.src)) {
  const src = normalizeScriptSrc(script.src as string);
  const isProtocolRelative = src.startsWith("//");
  const isAbsoluteUrl = /^https?:\/\//i.test(src);

  if (!isProtocolRelative && !isAbsoluteUrl) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(src)) {
      errors.push(`script com esquema não autorizado por script-src: ${src}`);
      continue;
    }
    // Same-origin: caminho absoluto ou relativo à raiz (index.html é a
    // raiz da SPA e <base href> é proibido pelo gate).
    const pathname = new URL(src, "https://acheguese.invalid/").pathname;
    if (!scriptSources.includes("'self'"))
      errors.push(`script same-origin não autorizado por script-src: ${src}`);
    let decodedPathname = pathname;
    try {
      decodedPathname = decodeURIComponent(pathname);
    } catch {
      errors.push(`script same-origin com caminho inválido: ${src}`);
      continue;
    }
    const filePath = localScriptPath(decodedPathname);
    const rootRelative = relative(resolve(root), filePath);
    if (
      rootRelative === ".." ||
      rootRelative.startsWith(`..${sep}`) ||
      resolve(root, rootRelative) !== filePath
    ) {
      errors.push(`script same-origin fora da raiz do projeto: ${src}`);
      continue;
    }
    if (!existsSync(filePath)) {
      errors.push(`arquivo de script same-origin ausente: ${src}`);
      continue;
    }

    const source = readFileSync(filePath, "utf8");
    for (const match of source.matchAll(
      /\.src\s*=\s*["'`](https?:\/\/[^"'`]+|\/\/[^"'`]+)["'`]/g,
    )) {
      dynamicExternalUrls.add(match[1]);
    }
    for (const match of source.matchAll(
      /setAttribute\(\s*["'`]src["'`]\s*,\s*["'`](https?:\/\/[^"'`]+|\/\/[^"'`]+)["'`]/g,
    )) {
      dynamicExternalUrls.add(match[1]);
    }
    for (const match of source.matchAll(
      /\bimport\(\s*["'`](https?:\/\/[^"'`]+|\/\/[^"'`]+)["'`]/g,
    )) {
      dynamicExternalUrls.add(match[1]);
    }
    continue;
  }

  const absolute = isProtocolRelative ? `https:${src}` : src;
  if (!scriptSources.some((source) => sourceAllowsUrl(source, absolute))) {
    errors.push(`script externo não autorizado por script-src: ${src}`);
  }
}

for (const url of dynamicExternalUrls) {
  const absolute = url.startsWith("//") ? `https:${url}` : url;
  if (!scriptSources.some((source) => sourceAllowsUrl(source, absolute))) {
    errors.push(
      `script injetado em runtime não autorizado por script-src: ${new URL(absolute).origin}`,
    );
  }
}

if (errors.length > 0) {
  console.error("FAIL: validação CSP encontrou inconsistências:");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log("TURNSTILE_CSP_CONTRACT_PASS");
console.log(
  `PASS: CSP sincronizada; ${scriptTags.length} scripts analisados, ${inlineScripts.length} inline, ${dynamicExternalUrls.size} origem dinâmica validada.`,
);
