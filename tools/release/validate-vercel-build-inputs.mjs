#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, posix, resolve } from "node:path";

const ROOT = process.cwd();
const PACKAGE_PATH = resolve(ROOT, "package.json");
const IGNORE_PATH = resolve(ROOT, ".vercelignore");

// Fail-closed: entrada obrigatoria ausente ou ilegivel reprova com FAIL,
// nunca com stack nem com verde sobre grafo vazio.
function readRequiredJson(absolute, label) {
  try {
    return JSON.parse(readFileSync(absolute, "utf8"));
  } catch (error) {
    console.error(
      `FAIL: inputs do build remoto não estão íntegros:\n  - ${label} ausente ou inválido: ${error.message}`,
    );
    process.exit(1);
  }
}

function readRequired(filePath, label) {
  try {
    return readFileSync(filePath, "utf8");
  } catch {
    console.error(
      `FAIL: inputs do build remoto não estão íntegros:\n  - ${label} ausente ou ilegível: ${filePath}`,
    );
    process.exit(1);
  }
}

const packageJson = readRequiredJson(PACKAGE_PATH, "package.json");
const errors = [];
const criticalInputs = new Map();
const criticalTrees = new Set();
const visitedImports = new Set();

function normalizePath(filePath) {
  return filePath.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/$/, "");
}

function relativeToRoot(filePath) {
  const absolute = resolve(ROOT, filePath);
  const relative = normalizePath(
    absolute.slice(ROOT.length).replace(/^[/\\]/, ""),
  );
  if (
    !relative ||
    absolute === ROOT ||
    absolute.startsWith(`${ROOT}\\`) ||
    absolute.startsWith(`${ROOT}/`)
  ) {
    return relative;
  }
  errors.push(`caminho crítico fora da raiz do projeto: ${filePath}`);
  return undefined;
}

function resolveLocalImport(fromFile, specifier) {
  const base = resolve(dirname(resolve(ROOT, fromFile)), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
    `${base}.cjs`,
    `${base}.json`,
    resolve(base, "index.ts"),
    resolve(base, "index.tsx"),
    resolve(base, "index.js"),
    resolve(base, "index.mjs"),
  ];
  return candidates.find((candidate) => existsSync(candidate));
}

// Tudo em public/ e servido no deploy (robots, sitemap, sw, manifest).
// Conferir so o diretorio contra o .vercelignore deixava regra como
// "public/robots.txt" ou "*.txt" tirar o arquivo do pacote com gate
// verde: cada arquivo vira input critico proprio. Public vazio reprova.
function addPublicAssets() {
  const publicRoot = resolve(ROOT, "public");
  if (!existsSync(publicRoot) || !statSync(publicRoot).isDirectory()) return;
  let count = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const absolute = join(dir, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else {
        count += 1;
        addCriticalInput(absolute, "asset público servido no deploy");
      }
    }
  };
  walk(publicRoot);
  if (count === 0)
    errors.push("input crítico vazio: public/ sem nenhum asset público");
}

function addCriticalInput(filePath, reason, followImports = false) {
  const relative = relativeToRoot(filePath);
  if (relative === undefined) return;
  const isNew = !criticalInputs.has(relative);
  if (isNew) criticalInputs.set(relative, new Set());
  criticalInputs.get(relative).add(reason);
  if (isNew && relative === "public") addPublicAssets();

  const absolute = resolve(ROOT, relative);
  if (
    !followImports ||
    visitedImports.has(relative) ||
    !existsSync(absolute) ||
    statSync(absolute).isDirectory()
  )
    return;
  visitedImports.add(relative);

  const extension = extname(relative);
  if (![".js", ".mjs", ".cjs", ".ts", ".tsx"].includes(extension)) return;

  const source = readFileSync(absolute, "utf8");
  const importPatterns = [
    /(?:import|export)\s+(?:[^'";]*?\s+from\s*)?["'](\.{1,2}\/[^"']+)["']/g,
    /\bimport\s*\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g,
    /require\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/g,
    // Dynamic import com literal (aspas ou crase sem interpolação): o
    // arquivo é carregado no build igual ao import estático.
    /import\(\s*["'`](\.{1,2}\/[^"'`$]+)["'`]\s*\)/g,
  ];
  for (const pattern of importPatterns) {
    for (const match of source.matchAll(pattern)) {
      const imported = resolveLocalImport(relative, match[1]);
      if (imported)
        addCriticalInput(imported, `import local de ${relative}`, true);
      else
        errors.push(
          `import local não resolvido em ${relative}: ${match[1]}`,
        );
    }
  }
}

function shellToken(value) {
  return value?.replace(/^(?:"([\s\S]*)"|'([\s\S]*)')$/, "$1$2");
}

// tsconfig é JSONC: comentários e vírgula final são legítimos. Sem parse
// não dá para provar a cadeia extends/references — reprova nomeado em
// vez de seguir verde (erro ≠ vazio).
function parseJsonc(source, label) {
  try {
    return JSON.parse(source);
  } catch {
    const stripped = source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:"'])\/\/[^\n]*/g, "$1")
      .replace(/,(\s*[}\]])/g, "$1");
    try {
      return JSON.parse(stripped);
    } catch {
      errors.push(`tsconfig ilegível para o validador: ${label}`);
      return undefined;
    }
  }
}

const visitedTsconfigs = new Set();

// O tsc lê a cadeia inteira: extends (relativo) e references são inputs
// do build tanto quanto o -p nomeado. Extends de pacote vem do
// node_modules (lockfile), não do upload.
function addTsconfigChain(filePath, reason) {
  const relative = relativeToRoot(filePath);
  if (relative === undefined) return;
  addCriticalInput(relative, reason);
  if (visitedTsconfigs.has(relative)) return;
  visitedTsconfigs.add(relative);

  const absolute = resolve(ROOT, relative);
  if (!existsSync(absolute) || statSync(absolute).isDirectory()) return;
  const config = parseJsonc(readFileSync(absolute, "utf8"), relative);
  if (!config) return;

  const dir = dirname(relative);
  const extendsList = Array.isArray(config.extends)
    ? config.extends
    : config.extends
      ? [config.extends]
      : [];
  for (const target of extendsList) {
    if (typeof target !== "string" || !/^\.{1,2}\//.test(target)) continue;
    const withExtension = target.endsWith(".json") ? target : `${target}.json`;
    addTsconfigChain(
      posix.join(dir.replaceAll("\\", "/"), withExtension),
      `extends de ${relative}`,
    );
  }
  for (const reference of config.references ?? []) {
    if (typeof reference?.path !== "string") continue;
    const target = posix.join(
      dir.replaceAll("\\", "/"),
      reference.path.replaceAll("\\", "/"),
    );
    addTsconfigChain(
      target.endsWith(".json") ? target : posix.join(target, "tsconfig.json"),
      `reference de ${relative}`,
    );
  }
}

const visitedScripts = new Set();
const visitingScripts = new Set();
const resolvedScripts = [];

function visitNpmScript(name) {
  if (visitedScripts.has(name)) return;
  if (visitingScripts.has(name)) {
    errors.push(
      `ciclo detectado na cadeia npm: ${[...visitingScripts, name].join(" -> ")}`,
    );
    return;
  }

  const command = packageJson.scripts?.[name];
  if (typeof command !== "string" || !command.trim()) {
    errors.push(`script npm referenciado mas ausente: ${name}`);
    return;
  }

  visitingScripts.add(name);
  resolvedScripts.push({ name, command });
  for (const match of command.matchAll(
    /\bnpm(?:\.cmd)?\s+run(?:-script)?\s+([A-Za-z0-9:_-]+)/g,
  )) {
    visitNpmScript(match[1]);
  }
  visitingScripts.delete(name);
  visitedScripts.add(name);
}

visitNpmScript("build:vercel");

addCriticalInput("package.json", "define a cadeia build:vercel");
addCriticalInput("package-lock.json", "lockfile usado por npm ci");
addCriticalInput("vercel.json", "configura o build remoto");
addCriticalInput(".vercelignore", "define o pacote de fontes enviado");

for (const { name, command } of resolvedScripts) {
  for (const match of command.matchAll(
    /(?:^|\s)(?:node|tsx)\s+("[^"]+"|'[^']+'|[^\s&|;]+)/g,
  )) {
    const entry = shellToken(match[1]);
    if (entry && !entry.startsWith("-"))
      addCriticalInput(entry, `entrypoint de npm run ${name}`, true);
  }

  if (/(?:^|\s)tsc(?:\s|$)/.test(command)) {
    const project = command.match(
      /(?:^|\s)(?:-p|--project)\s+("[^"]+"|'[^']+'|[^\s&|;]+)/,
    )?.[1];
    addTsconfigChain(
      shellToken(project) ?? "tsconfig.json",
      `configuração TypeScript de npm run ${name}`,
    );
  }

  if (/(?:^|\s)eslint(?:\s|$)/.test(command)) {
    addCriticalInput(
      "eslint.config.js",
      `configuração ESLint de npm run ${name}`,
      true,
    );
    for (const match of command.matchAll(/(?:^|\s)(src|api)(?=\s|$)/g)) {
      addCriticalInput(match[1], `alvo ESLint de npm run ${name}`);
      criticalTrees.add(match[1]);
    }
  }

  if (/(?:^|\s)vite\s+build(?:\s|$)/.test(command)) {
    addCriticalInput(
      "vite.config.ts",
      `configuração Vite de npm run ${name}`,
      true,
    );
    addCriticalInput("index.html", `entrada HTML de npm run ${name}`);
    addCriticalInput("src/main.tsx", `entrada da aplicação de npm run ${name}`);
    addCriticalInput("public", `assets públicos de npm run ${name}`);
    criticalTrees.add("src");
    criticalTrees.add("public");
    // Build de produção do Vite carrega .env e .env.production do
    // upload; excluí-los muda as VITE_* em silêncio (.env.local é
    // local por definição e fica fora).
    addCriticalInput(".env", `env carregado pelo Vite em npm run ${name}`);
    addCriticalInput(
      ".env.production",
      `env de produção carregado pelo Vite em npm run ${name}`,
    );
  }
}

if (existsSync(resolve(ROOT, "index.html"))) {
  const html = readFileSync(resolve(ROOT, "index.html"), "utf8");
  // script src e link href (manifest, ícone, CSS) same-origin são
  // servidos do upload: referenciar e excluir no .vercelignore quebra
  // em produção sem quebrar o build.
  for (const match of html.matchAll(
    /<(script|link)\b[^>]*\b(?:src|href)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>\u0060]+))[^>]*>/gi,
  )) {
    const src = match[2] ?? match[3] ?? match[4];
    if (!src?.startsWith("/") || src.startsWith("//")) continue;
    const pathname = src.split(/[?#]/, 1)[0];
    addCriticalInput(
      pathname.startsWith("/src/")
        ? pathname.slice(1)
        : posix.join("public", pathname.slice(1)),
      `${match[1].toLowerCase()} same-origin referenciado por index.html`,
    );
  }
}

function globToRegex(glob) {
  let regex = "";
  for (let index = 0; index < glob.length; index += 1) {
    const character = glob[index];
    if (character === "*") {
      if (glob[index + 1] === "*") {
        index += 1;
        if (glob[index + 1] === "/") {
          index += 1;
          regex += "(?:.*/)?";
        } else {
          regex += ".*";
        }
      } else {
        regex += "[^/]*";
      }
    } else if (character === "?") {
      regex += "[^/]";
    } else {
      regex += character.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
    }
  }
  return new RegExp(`^${regex}$`);
}

function parseIgnoreRules(source) {
  const rules = [];
  for (const rawLine of source.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const negated = line.startsWith("!");
    if (negated) line = line.slice(1);
    if (!line) continue;
    if (line.includes("["))
      errors.push(
        `padrão .vercelignore não suportado pelo validador: ${rawLine}`,
      );
    const anchored = line.startsWith("/");
    if (anchored) line = line.slice(1);
    const directoryOnly = line.endsWith("/");
    if (directoryOnly) line = line.slice(0, -1);
    const normalized = normalizePath(line);
    rules.push({
      negated,
      anchored,
      directoryOnly,
      hasSlash: normalized.includes("/"),
      pattern: normalized,
      regex: globToRegex(normalized),
      raw: rawLine,
    });
  }
  return rules;
}

function ruleMatches(rule, filePath, isDirectory) {
  const segments = filePath.split("/");
  if (!rule.anchored && !rule.hasSlash) {
    const limit =
      rule.directoryOnly && !isDirectory
        ? segments.length - 1
        : segments.length;
    return segments.slice(0, limit).some((segment) => rule.regex.test(segment));
  }

  const candidates = [filePath];
  for (let index = 1; index < segments.length; index += 1) {
    candidates.push(segments.slice(0, index).join("/"));
  }
  return candidates.some((candidate) => rule.regex.test(candidate));
}

const ignoreRules = parseIgnoreRules(
  readRequired(IGNORE_PATH, ".vercelignore"),
);

function ignoredByVercel(filePath, isDirectory) {
  let ignored = false;
  for (const rule of ignoreRules) {
    if (ruleMatches(rule, filePath, isDirectory)) ignored = !rule.negated;
  }
  return ignored;
}

for (const [filePath, reasons] of [...criticalInputs.entries()].sort(
  ([left], [right]) => left.localeCompare(right),
)) {
  const absolute = resolve(ROOT, filePath);
  if (!existsSync(absolute)) {
    errors.push(
      `input crítico ausente: ${filePath} (${[...reasons].join("; ")})`,
    );
    continue;
  }
  if (ignoredByVercel(filePath, statSync(absolute).isDirectory())) {
    errors.push(
      `input crítico excluído por .vercelignore: ${filePath} (${[...reasons].join("; ")})`,
    );
  }
}

if (criticalInputs.size === 0)
  errors.push("nenhum input crítico derivado da cadeia build:vercel");
// Árvores críticas (src/public/api): conferir só os arquivos nomeados
// deixava excluir subárvore ou extensão inteira (src/core/,
// public/territory/, *.css) com PASS — o arquivo excluído nem existe
// no upload para ser enumerado. A prova é sobre as regras: sondas de
// caminhos representativos + um exemplar concreto de cada regra
// positiva dentro da árvore, avaliados com a semântica completa
// (negações posteriores contam). Exclusões que o build não consome
// (teste/spec/docs/log) seguem legítimas.
const TREE_PROBE_EXTENSIONS = {
  src: ["ts", "tsx", "css", "json", "svg", "png", "woff2"],
  public: [
    "js",
    "css",
    "json",
    "html",
    "png",
    "svg",
    "ico",
    "txt",
    "xml",
    "webmanifest",
    "woff2",
    "webp",
  ],
  api: ["ts", "js", "mjs", "json"],
};
const SAFE_EXCLUSION =
  /(?:\.(?:test|spec)\.[^.]+|\.md|\.log|\.swp|~)$|^\.DS_Store$/;

function isSafeExclusion(filePath) {
  const segments = filePath.split("/");
  return (
    segments.some(
      (segment) => segment === "__tests__" || segment === "node_modules",
    ) || SAFE_EXCLUSION.test(segments.at(-1))
  );
}

const treeErrors = new Set();
function checkTreePath(filePath, origin) {
  if (isSafeExclusion(filePath)) return;
  if (ignoredByVercel(filePath, false)) {
    treeErrors.add(
      `input crítico excluído por .vercelignore: ${filePath} (${origin})`,
    );
  }
}

for (const tree of [...criticalTrees].sort()) {
  for (const extension of TREE_PROBE_EXTENSIONS[tree] ?? ["ts"]) {
    checkTreePath(
      `${tree}/probe.${extension}`,
      `sonda da árvore crítica ${tree}/`,
    );
    checkTreePath(
      `${tree}/nested/probe.${extension}`,
      `sonda da árvore crítica ${tree}/`,
    );
  }
}

for (const rule of ignoreRules) {
  if (rule.negated) continue;
  const exemplar = rule.pattern
    .split("/")
    .map((segment) =>
      segment === "**"
        ? "nested"
        : segment.replaceAll("*", "probe").replaceAll("?", "x"),
    )
    .join("/");
  const [firstSegment] = exemplar.split("/");
  if (!criticalTrees.has(firstSegment)) continue;
  checkTreePath(exemplar, `regra ${rule.raw.trim()}`);
  // Regra de diretório/sem extensão também exclui tudo abaixo dela.
  if (!exemplar.split("/").at(-1).includes(".")) {
    checkTreePath(`${exemplar}/probe.ts`, `regra ${rule.raw.trim()}`);
  }
}
errors.push(...[...treeErrors].sort());

if (errors.length > 0) {
  console.error("FAIL: inputs do build remoto não estão íntegros:");
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(
  `PASS: ${criticalInputs.size} inputs críticos derivados de ${resolvedScripts.length} scripts npm estão disponíveis para o build Vercel.`,
);
