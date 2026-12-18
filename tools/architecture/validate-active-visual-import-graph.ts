#!/usr/bin/env tsx

import fs from "node:fs";
import path from "node:path";

/**
 * Gate SSOT visual do grafo ativo (fail-closed).
 *
 * O veredito e pelo alvo resolvido de cada specifier local alcancavel das
 * raizes ativas, nao pela grafia exata. O validador anterior so casava
 * `import("...")`/`from "..."` em .ts/.tsx/.css e resolvia specifier com
 * ponto no nome (`./pagina.visual`, `@/shared/config/security.config`)
 * como arquivo exato: 129 arestas locais da base nao resolviam e 122
 * arquivos saiam do grafo sem aviso. Tambem escapavam: lazy import
 * relativo/template em activeLazyImports, `import{a}from'...'`, @import
 * de CSS, specifier nao resolvido (silencioso), cor crua hsl()/oklch()
 * numerica, fontWeight numerico em style, classe font-light/black e
 * fonte legada em caixa baixa.
 */

const ACTIVE_LAZY_IMPORTS_FILE = "src/app/routes/activeLazyImports.ts";
const ACTIVE_VISUAL_COMPOSITION_FILES = [
  "src/app/routes/sections/AppLayoutRoutes.tsx",
  "src/app/routes/sections/CentralRoutes.tsx",
  "src/app/components/AppLayoutSidebar.tsx",
] as const;

const SOURCE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
] as const;
const RESOLVABLE_EXTENSIONS = [...SOURCE_EXTENSIONS, ".css"] as const;
// Specifier estilo ESM/TS apontando para a saida .js do fonte .ts.
const EXTENSION_SUBSTITUTIONS: ReadonlyArray<readonly [string, string[]]> = [
  [".js", [".ts", ".tsx", ".mts"]],
  [".jsx", [".tsx"]],
  [".mjs", [".mts"]],
  [".cjs", [".cts"]],
];

// Cor crua: hex sempre; funcao de cor so quando o primeiro argumento e
// numerico (hsl(var(--token)) e hsl(${canalDoToken}) sao SSOT legitimo).
const RAW_RUNTIME_COLOR_RE =
  /(?:#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\s*\(\s*[0-9.])/;
const LEGACY_FONT_RE =
  /(?:DM[\s_-]?Sans|Space[\s_-]?Grotesk|Manrope|Bricolage[\s_-]?Grotesk)/i;
const CSS_FONT_WEIGHT_RE = /font-weight\s*:\s*(\d{3})\b/g;
const ARBITRARY_TAILWIND_WEIGHT_RE = /font-\[(\d{3})\]/g;
const JS_FONT_WEIGHT_RE = /\bfontWeight\s*:\s*["']?(\d{3})\b/g;
// Pesos Tailwind fora dos carregados (400/500/600/700/800).
const UNSUPPORTED_TAILWIND_WEIGHT_RE =
  /\bfont-(thin|extralight|light|black)(?![-\w])/g;
const APPROVED_FONT_WEIGHTS = new Set(["400", "500", "600", "700", "800"]);

const COMMENT = String.raw`(?:\s|/\*[\s\S]*?\*/|//[^\n]*(?:\n|$))*`;
const STRING_LITERAL = String.raw`(["'\`])((?:\\.|(?!\1)[^\\])*?)\1`;
// import/export ... from "spec" (incl. sem espaco e comentario no meio),
// import "spec" (side-effect) e require("spec").
const FROM_RE = new RegExp(String.raw`\bfrom${COMMENT}${STRING_LITERAL}`, "g");
const SIDE_EFFECT_IMPORT_RE = new RegExp(
  String.raw`\bimport${COMMENT}${STRING_LITERAL}`,
  "g",
);
const REQUIRE_RE = new RegExp(
  String.raw`\brequire${COMMENT}\(${COMMENT}${STRING_LITERAL}${COMMENT}\)`,
  "g",
);
const DYNAMIC_IMPORT_RE = new RegExp(
  String.raw`\bimport${COMMENT}\(([^()]*(?:\([^()]*\)[^()]*)*)\)`,
  "g",
);
const CSS_IMPORT_RE =
  /@import\s+(?:url\(\s*)?(?:(["'])([^"']+)\1|([^)"'\s]+))\s*\)?/g;
const CONCAT_LITERAL_RE = new RegExp(
  String.raw`^${COMMENT}${STRING_LITERAL}(?:${COMMENT}\+${COMMENT}${STRING_LITERAL})*${COMMENT}$`,
);

export interface ActiveVisualGraphReport {
  violations: string[];
  roots: string[];
  graph: string[];
  visualFiles: string[];
}

function normalizeRelative(relative: string): string {
  return relative.split(path.sep).join("/");
}

function isSourceFile(relative: string): boolean {
  return SOURCE_EXTENSIONS.some((extension) => relative.endsWith(extension));
}

function isVisualFile(relative: string): boolean {
  return (
    relative.endsWith(".tsx") ||
    relative.endsWith(".jsx") ||
    relative.endsWith(".css")
  );
}

/** Specifier local normalizado, ou null para pacote externo. */
export function normalizeLocalSpecifier(specifier: string): string | null {
  let normalized = specifier.replace(/\\/g, "/");
  normalized = normalized.split(/[?#]/)[0];
  try {
    normalized = decodeURIComponent(normalized);
  } catch {
    // Mantem a grafia crua; a resolucao falha e vira violacao.
  }
  if (
    normalized.startsWith("@/") ||
    normalized.startsWith("./") ||
    normalized.startsWith("../") ||
    normalized.startsWith("/src/")
  ) {
    return normalized;
  }
  return null;
}

function isFile(absolute: string): boolean {
  try {
    return fs.statSync(absolute).isFile();
  } catch {
    return false;
  }
}

/**
 * Resolve um specifier local para o caminho relativo a raiz do repo.
 * Nome com ponto (`security.config`) tenta as extensoes de fonte e
 * index.*; specifier .js tenta o fonte .ts correspondente.
 */
export function resolveLocalImport(
  rootDir: string,
  fromRelative: string,
  specifier: string,
): string | null {
  const normalized = normalizeLocalSpecifier(specifier);
  if (!normalized) return null;

  let base: string;
  if (normalized.startsWith("@/")) {
    base = path.join(rootDir, "src", normalized.slice(2));
  } else if (normalized.startsWith("/src/")) {
    base = path.join(rootDir, normalized.slice(1));
  } else {
    base = path.resolve(
      path.dirname(path.join(rootDir, fromRelative)),
      normalized,
    );
  }

  const candidates = [base];
  for (const extension of RESOLVABLE_EXTENSIONS) {
    candidates.push(`${base}${extension}`);
  }
  for (const [from, replacements] of EXTENSION_SUBSTITUTIONS) {
    if (base.endsWith(from)) {
      for (const replacement of replacements) {
        candidates.push(`${base.slice(0, -from.length)}${replacement}`);
      }
    }
  }
  for (const extension of RESOLVABLE_EXTENSIONS) {
    candidates.push(path.join(base, `index${extension}`));
  }

  const resolved = candidates.find((candidate) => isFile(candidate));
  if (!resolved) return null;
  return normalizeRelative(path.relative(rootDir, resolved));
}

interface ExtractedSpecifiers {
  local: string[];
  /** import()/require() com argumento nao-literal: fail-closed. */
  nonLiteral: string[];
}

/** Junta `"a" + 'b'`/template sem interpolacao; null se nao-literal. */
function literalSpecifierValue(expression: string): string | null {
  if (!CONCAT_LITERAL_RE.test(expression)) return null;
  const parts: string[] = [];
  const literalRe = new RegExp(STRING_LITERAL, "g");
  for (const match of expression.matchAll(literalRe)) {
    if (match[2].includes("${")) return null;
    parts.push(match[2]);
  }
  return parts.join("");
}

function extractSpecifiers(
  relative: string,
  source: string,
): ExtractedSpecifiers {
  const local = new Set<string>();
  const nonLiteral: string[] = [];

  const add = (specifier: string) => {
    if (normalizeLocalSpecifier(specifier)) local.add(specifier);
  };

  if (relative.endsWith(".css")) {
    CSS_IMPORT_RE.lastIndex = 0;
    for (const match of source.matchAll(CSS_IMPORT_RE)) {
      add(match[2] ?? match[3]);
    }
    return { local: [...local], nonLiteral };
  }

  for (const pattern of [FROM_RE, SIDE_EFFECT_IMPORT_RE, REQUIRE_RE]) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) {
      if (match[2].includes("${")) {
        nonLiteral.push(match[0].slice(0, 60));
        continue;
      }
      add(match[2]);
    }
  }

  DYNAMIC_IMPORT_RE.lastIndex = 0;
  for (const match of source.matchAll(DYNAMIC_IMPORT_RE)) {
    const value = literalSpecifierValue(match[1]);
    if (value === null) {
      nonLiteral.push(match[0].slice(0, 60));
    } else {
      add(value);
    }
  }

  return { local: [...local], nonLiteral };
}

function validateVisualFile(
  rootDir: string,
  relative: string,
  violations: string[],
): void {
  const content = fs.readFileSync(path.join(rootDir, relative), "utf8");

  if (isVisualFile(relative) && RAW_RUNTIME_COLOR_RE.test(content)) {
    violations.push(
      `${relative}: raw runtime color found in active visual import graph; use semantic SSOT tokens.`,
    );
  }
  if (LEGACY_FONT_RE.test(content)) {
    violations.push(
      `${relative}: legacy font found in active visual import graph.`,
    );
  }

  for (const regex of [
    CSS_FONT_WEIGHT_RE,
    ARBITRARY_TAILWIND_WEIGHT_RE,
    JS_FONT_WEIGHT_RE,
  ]) {
    regex.lastIndex = 0;
    for (const match of content.matchAll(regex)) {
      if (!APPROVED_FONT_WEIGHTS.has(match[1])) {
        violations.push(
          `${relative}: unsupported font weight ${match[1]}; loaded weights are 400, 500, 600, 700 and 800.`,
        );
      }
    }
  }

  UNSUPPORTED_TAILWIND_WEIGHT_RE.lastIndex = 0;
  for (const match of content.matchAll(UNSUPPORTED_TAILWIND_WEIGHT_RE)) {
    violations.push(
      `${relative}: unsupported Tailwind font weight class font-${match[1]}; loaded weights are 400, 500, 600, 700 and 800.`,
    );
  }
}

export function collectActiveVisualViolations(
  rootDir: string,
): ActiveVisualGraphReport {
  const violations: string[] = [];
  const roots = new Set<string>(ACTIVE_VISUAL_COMPOSITION_FILES);

  const lazyAbsolute = path.join(rootDir, ACTIVE_LAZY_IMPORTS_FILE);
  if (!isFile(lazyAbsolute)) {
    violations.push(
      `${ACTIVE_LAZY_IMPORTS_FILE}: active runtime import owner is missing.`,
    );
  } else {
    roots.add(ACTIVE_LAZY_IMPORTS_FILE);
    const source = fs.readFileSync(lazyAbsolute, "utf8");
    const { local, nonLiteral } = extractSpecifiers(
      ACTIVE_LAZY_IMPORTS_FILE,
      source,
    );
    for (const snippet of nonLiteral) {
      violations.push(
        `${ACTIVE_LAZY_IMPORTS_FILE}: non-literal import (${snippet}...) cannot be proven active-graph safe.`,
      );
    }
    for (const specifier of local) {
      const resolved = resolveLocalImport(
        rootDir,
        ACTIVE_LAZY_IMPORTS_FILE,
        specifier,
      );
      if (!resolved) {
        violations.push(
          `${ACTIVE_LAZY_IMPORTS_FILE}: active import ${specifier} could not be resolved.`,
        );
        continue;
      }
      roots.add(resolved);
    }
  }

  const visited = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const relative = queue.shift();
    if (!relative || visited.has(relative)) continue;

    const absolute = path.join(rootDir, relative);
    if (!isFile(absolute)) {
      violations.push(`${relative}: active import graph file is missing.`);
      continue;
    }
    visited.add(relative);

    if (!isSourceFile(relative) && !relative.endsWith(".css")) continue;

    const source = fs.readFileSync(absolute, "utf8");
    const { local, nonLiteral } = extractSpecifiers(relative, source);
    for (const snippet of nonLiteral) {
      violations.push(
        `${relative}: non-literal import (${snippet}...) cannot be proven active-graph safe.`,
      );
    }
    for (const specifier of local) {
      const resolved = resolveLocalImport(rootDir, relative, specifier);
      if (!resolved) {
        violations.push(
          `${relative}: local import ${specifier} could not be resolved; the active graph cannot be proven complete.`,
        );
        continue;
      }
      if (!visited.has(resolved)) queue.push(resolved);
    }
  }

  const graph = [...visited].sort();
  for (const relative of graph) {
    if (isSourceFile(relative) || relative.endsWith(".css")) {
      validateVisualFile(rootDir, relative, violations);
    }
  }

  return {
    violations,
    roots: [...roots].sort(),
    graph,
    visualFiles: graph.filter(isVisualFile),
  };
}

function main(): void {
  const { violations, roots, graph, visualFiles } =
    collectActiveVisualViolations(process.cwd());

  if (violations.length > 0) {
    console.error("Active visual import graph SSOT violations:\n");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }

  console.log(
    `Active visual import graph SSOT valid: ${roots.length} root(s), ${graph.length} local runtime file(s), ${visualFiles.length} visual file(s) checked transitively.`,
  );
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath.endsWith("validate-active-visual-import-graph.ts")) {
  main();
}
