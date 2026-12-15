#!/usr/bin/env node
// Gate de exposição do dist: tudo que está em dist/ é servido publicamente
// (outputDirectory da Vercel é o dist inteiro e o rewrite /(.*) não bloqueia
// arquivo existente). Este validador é allowlist, não denylist: arquivo novo
// no dist reprova até ser declarado aqui de propósito.
//
// Complementa, sem substituir, os gates específicos de sourcemap e de
// artefatos de análise de bundle: aqui entram docs, fontes, segredos,
// backups, JSON/XML/HTML fora do contrato e qualquer cópia de public/ que
// não seja asset público declarado.
import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Arquivos de raiz que o produto serve de propósito.
const ROOT_ALLOWLIST = new Set([
  "index.html",
  "offline.html",
  "google-site-verification.html",
  "manifest.json",
  "release.json",
  "robots.txt",
  "ads.txt",
  "sitemap.xml",
  "sw.js",
  "service-worker.js",
  "offline.js",
  "theme-init.js",
  "favicon.ico",
  "badge-72x72.png",
  "icon-192x192.png",
  "icon-512x512.png",
  "og-image.png",
  "placeholder.svg",
]);

// Única exceção oculta: security.txt é público por desenho (RFC 9116).
const HIDDEN_ALLOWLIST = new Set([".well-known/security.txt"]);

const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
  ".gif",
  ".svg",
  ".ico",
]);

// Saída do bundler: código, estilo, mídia e fontes. Sem .map (gate próprio),
// sem .json/.xml/.html soltos em assets e sem documento/fonte.
const ASSET_EXTENSIONS = new Set([
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".eot",
  ".wasm",
  ".mp3",
  ".mp4",
  ".webm",
  ...IMAGE_EXTENSIONS,
]);

// Pastas copiadas de public/: só imagem. README, nota ou dado aqui dentro
// vira URL pública sem passar por revisão de conteúdo.
const PUBLIC_IMAGE_DIRS = ["auth/", "images/", "territory/"];

const SENSITIVE_BASENAME =
  /^(\.env(\..*)?|.*\.(pem|key|p12|pfx|keystore|sql|dump|bak|orig|swp|log)|id_rsa.*|credentials.*|.*secret.*)$/i;
const DOC_OR_SOURCE_EXTENSION =
  /\.(md|markdown|mdx|rst|adoc|ts|tsx|mts|cts|jsx|vue|svelte|scss|sass|less|py|rb|php|sh|ps1|ya?ml|toml|ini|cfg|conf)$/i;

function extensionOf(relativePath) {
  const base = posix.basename(relativePath);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot).toLowerCase() : "";
}

export function classifyDistArtifact(relativePath) {
  const normalized = relativePath.replaceAll("\\", "/").replace(/^\.\//, "");
  const base = posix.basename(normalized);

  if (HIDDEN_ALLOWLIST.has(normalized)) return null;
  if (normalized.split("/").some((segment) => segment.startsWith("."))) {
    return "arquivo ou pasta oculta no dist";
  }
  if (SENSITIVE_BASENAME.test(base)) {
    return "nome sensível (segredo, dump, backup ou log) no dist";
  }
  if (DOC_OR_SOURCE_EXTENSION.test(base)) {
    return "documentação ou código-fonte no dist";
  }
  if (!normalized.includes("/")) {
    return ROOT_ALLOWLIST.has(normalized)
      ? null
      : "arquivo de raiz fora da allowlist pública";
  }
  if (normalized.startsWith("assets/")) {
    return ASSET_EXTENSIONS.has(extensionOf(normalized))
      ? null
      : "extensão fora do contrato de assets do bundler";
  }
  if (PUBLIC_IMAGE_DIRS.some((dir) => normalized.startsWith(dir))) {
    return IMAGE_EXTENSIONS.has(extensionOf(normalized))
      ? null
      : "pasta pública de imagens com arquivo que não é imagem";
  }
  return "pasta fora da allowlist pública do dist";
}

export function validateDistPublicArtifacts(distDir) {
  const failures = [];
  if (!existsSync(distDir) || !lstatSync(distDir).isDirectory()) {
    return [`dist ausente ou não é diretório: ${distDir}`];
  }

  const walk = (absoluteDir, relativeDir) => {
    for (const entry of readdirSync(absoluteDir).sort()) {
      const absolute = join(absoluteDir, entry);
      const relative = relativeDir ? `${relativeDir}/${entry}` : entry;
      const stat = lstatSync(absolute);
      if (stat.isSymbolicLink()) {
        failures.push(`${relative}: symlink no dist não é permitido`);
        continue;
      }
      if (stat.isDirectory()) {
        walk(absolute, relative);
        continue;
      }
      const reason = classifyDistArtifact(relative);
      if (reason) failures.push(`${relative}: ${reason}`);
    }
  };

  walk(distDir, "");
  if (!existsSync(join(distDir, "index.html"))) {
    failures.push("index.html: ausente no dist (build incompleto)");
  }
  return failures;
}

const isMain =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const distDir = resolve(process.cwd(), process.argv[2] ?? "dist");
  const failures = validateDistPublicArtifacts(distDir);
  if (failures.length > 0) {
    console.error("[dist-artifacts] artefatos públicos não declarados:");
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }
  console.log("[dist-artifacts] ok: dist só contém artefatos públicos declarados");
}
