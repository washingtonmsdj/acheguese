#!/usr/bin/env tsx

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const GASTRONOMY_ROOT = "src/modules/business/gastronomy";
const SSOT_REGISTRY_PATH = "docs/architecture/SSOT_REGISTRY.md";
const RETIRED_GASTRONOMY_TABLE = "gastronomy_establishments";
const CANONICAL_GASTRONOMY_TABLE = "gastronomy_profiles";
const CANONICAL_GASTRONOMY_PROFILE_SERVICE = "src/core/business/services/GastronomyProfileService.ts";

const RETIRED_ORPHAN_FILES = new Set([
  "eslint-rules/no-direct-supabase-queries.js",
]);

// Gastronomy runtime integration debt is expected to stay at zero.
const ALLOWED_DIRECT_RUNTIME_INTEGRATION_FILES = new Set<string>();

// All legacy -> core compatibility bridges have been retired.
const REQUIRED_CORE_BRIDGES = new Map<string, string>();

// Historical compatibility imports remain forbidden even after their bridges are retired.
const FORBIDDEN_COMPATIBILITY_IMPORTS = new Map([
  ["@/modules/business/gastronomy/services/gastronomy-runtime.queries", "@/core/business/services/gastronomy-runtime.queries"],
  ["@/modules/business/gastronomy/services/GastronomyProfileService", "@/core/business/services/GastronomyProfileService"],
  ["@/modules/business/gastronomy/services/MenuService", "@/core/business/services/MenuService"],
  ["@/modules/business/gastronomy/niches/types", "@/core/business/niches/types"],
  ["@/modules/business/gastronomy/niches/pizzaria/PizzaAdminService", "@/core/business/niches/pizzaria/PizzaAdminService"],
]);

// These are NOT bridges. They intentionally combine canonical core contracts
// with module-owned UI/cart/taxonomy contracts and therefore remain legitimate
// module surfaces during G2.
const MODULE_LOCAL_CONTRACT_SURFACES = new Map([
  ["src/modules/business/gastronomy/types/gastronomy/index.ts", "@/core/business/types/gastronomy"],
  ["src/modules/business/gastronomy/types/menu.ts", "@/core/business/types/gastronomyMenu"],
  ["src/modules/business/gastronomy/niches/pizzaria/types.ts", "@/core/business/niches/pizzaria/types"],
]);

const RETIRED_CORE_BRIDGES = new Set([
  "src/modules/business/gastronomy/services/gastronomy.queries.ts",
  "src/modules/business/gastronomy/services/gastronomy-runtime.queries.ts",
  "src/modules/business/gastronomy/services/resolveGastronomyBusinessId.ts",
  "src/modules/business/gastronomy/services/activity.queries.ts",
  "src/modules/business/gastronomy/services/favorites.queries.ts",
  "src/modules/business/gastronomy/services/review.queries.ts",
  "src/modules/business/gastronomy/services/menu.queries.ts",
  "src/modules/business/gastronomy/services/DeliveryAreaService.ts",
  "src/modules/business/gastronomy/services/GastronomyProfileService.ts",
  "src/modules/business/gastronomy/services/MenuService.ts",
  "src/modules/business/gastronomy/niches/types.ts",
  "src/modules/business/gastronomy/niches/versioning/types.ts",
  "src/modules/business/gastronomy/niches/versioning/NicheVersioningService.ts",
  "src/modules/business/gastronomy/niches/pizzaria/PizzaAdminService.ts",
]);

const CODE_FILE_RE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

export function isRuntimeCodeFile(filePath: string): boolean {
  const normalized = normalize(filePath);
  return CODE_FILE_RE.test(normalized)
    && !normalized.includes("/__tests__/")
    && !normalized.includes(".test.")
    && !normalized.includes(".spec.");
}

/** Remove // and block comments without touching string/template literals. */
export function stripComments(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < source.length && source[j] !== ch) {
        if (source[j] === "\\") j += 1;
        j += 1;
      }
      out += source.slice(i, Math.min(j + 1, source.length));
      i = j + 1;
    } else if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
    } else if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 2;
      out += " ";
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** Join adjacent string-literal concatenations: "a" + 'b' -> "ab". */
export function joinStringConcats(source: string): string {
  const re = /(["'`])((?:\\.|(?!\1)[^\\])*)\1\s*\+\s*(["'`])((?:\\.|(?!\3)[^\\])*)\3/g;
  let prev = source;
  for (;;) {
    const joined = prev.replace(re, (m, _q1, a: string, _q2, b: string) =>
      a.includes("${") || b.includes("${") ? m : `"${a}${b}"`);
    if (joined === prev) return joined;
    prev = joined;
  }
}

function prepare(source: string): string {
  return joinStringConcats(stripComments(source));
}

const TYPE_ONLY_STMT_RE =
  /\b(?:import|export)\s+type\b[^;]*?\bfrom\s*["'`]([^"'`]+)["'`]/g;
const ALL_TYPE_NAMED_RE =
  /\bimport\s*\{([^}]*)\}\s*from\s*["'`]([^"'`]+)["'`]/g;

export interface ModuleSpecifier {
  specifier: string;
  typeOnly: boolean;
}

/**
 * Extract every statically resolvable module specifier: static imports,
 * re-exports, side-effect imports, dynamic import()/require() with a
 * literal, template or concatenated argument, and import()/require() of a
 * variable initialized with a string literal. Type-only imports are marked
 * (they are not runtime persistence debt) but a comment or string can no
 * longer swallow a real runtime import into a fake `import type`.
 */
export function extractModuleSpecifiers(source: string): ModuleSpecifier[] {
  let content = prepare(source);
  const found: ModuleSpecifier[] = [];

  const blank = (match: string) => " ".repeat(match.length);
  content = content.replace(TYPE_ONLY_STMT_RE, (m, spec: string) => {
    found.push({ specifier: spec, typeOnly: true });
    return blank(m);
  });
  content = content.replace(ALL_TYPE_NAMED_RE, (m, names: string, spec: string) => {
    const parts = names.split(",").map((n) => n.trim()).filter(Boolean);
    if (parts.length > 0 && parts.every((n) => /^type\s+/.test(n))) {
      found.push({ specifier: spec, typeOnly: true });
      return blank(m);
    }
    return m;
  });

  const literalVars = new Map<string, string>();
  for (const m of content.matchAll(
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*["'`]([^"'`]+)["'`]/g,
  )) {
    literalVars.set(m[1], m[2]);
  }

  const runtimeRes = [
    /\bfrom\s*["'`]([^"'`]+)["'`]/g,
    /\bimport\s*["'`]([^"'`]+)["'`]/g,
    /\bimport\s*\(\s*["'`]([^"'`]+)["'`]/g,
    /\brequire\s*\(\s*["'`]([^"'`]+)["'`]/g,
  ];
  for (const re of runtimeRes) {
    for (const m of content.matchAll(re)) {
      found.push({ specifier: m[1], typeOnly: false });
    }
  }
  for (const m of content.matchAll(/\b(?:import|require)\s*\(\s*([A-Za-z_$][\w$]*)\s*\)/g)) {
    const spec = literalVars.get(m[1]);
    if (spec !== undefined) found.push({ specifier: spec, typeOnly: false });
  }
  return found;
}

/**
 * Resolve a specifier to a repo-relative path (no extension, no /index),
 * or null for bare package specifiers. Backslashes, query/hash suffixes
 * and template interpolations (static prefix) cannot hide the target.
 */
export function resolveSpecifier(specifier: string, fromRelative: string): string | null {
  let spec = normalize(specifier).split("${")[0].split(/[?#]/)[0];
  if (spec.startsWith("@/")) {
    spec = `src/${spec.slice(2)}`;
  } else if (spec.startsWith("./") || spec.startsWith("../")) {
    spec = path.posix.normalize(path.posix.join(path.posix.dirname(fromRelative), spec));
  } else {
    return null;
  }
  spec = spec.replace(/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, "").replace(/\/index$/, "");
  return spec.replace(/\/+$/, "");
}

const FORBIDDEN_RESOLVED = new Map(
  [...FORBIDDEN_COMPATIBILITY_IMPORTS].map(([legacy, canonical]) => [
    resolveSpecifier(legacy, "src/index.ts") as string,
    { legacy, canonical },
  ]),
);

export function containsRetiredTable(source: string): boolean {
  return prepare(source).includes(RETIRED_GASTRONOMY_TABLE);
}

function walk(root: string, dirRelative: string, violations: string[]): string[] {
  const files: string[] = [];
  const visitedDirs = new Set<string>();
  const visit = (relative: string): void => {
    const absolute = path.join(root, relative);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(absolute); // follows symlinks; broken link throws
    } catch {
      violations.push(`${relative}: unreadable or broken symlink in scanned source tree (fail-closed).`);
      return;
    }
    if (stat.isDirectory()) {
      const real = fs.realpathSync(absolute);
      if (visitedDirs.has(real)) return;
      visitedDirs.add(real);
      for (const entry of fs.readdirSync(absolute)) {
        visit(`${relative}/${entry}`);
      }
    } else if (stat.isFile() && isRuntimeCodeFile(relative)) {
      files.push(relative);
    }
  };
  visit(dirRelative);
  return files;
}

function pathPresent(root: string, relative: string): boolean {
  try {
    fs.lstatSync(path.join(root, relative)); // broken symlink still counts
    return true;
  } catch {
    return false;
  }
}

export function collectViolations(root: string): string[] {
  const violations: string[] = [];
  const actualDirectRuntimeIntegrationFiles = new Set<string>();

  if (!pathPresent(root, GASTRONOMY_ROOT)) {
    violations.push(`Gastronomy module root missing: ${GASTRONOMY_ROOT}`);
    return violations;
  }
  if (!pathPresent(root, "src")) {
    violations.push("src root missing: cannot scan runtime source (fail-closed).");
    return violations;
  }

  for (const orphanFile of RETIRED_ORPHAN_FILES) {
    if (pathPresent(root, orphanFile)) {
      violations.push(`${orphanFile}: callerless legacy lint rule was recreated; use the active eslint SSOT plugin and architecture validators instead.`);
    }
  }

  const ssotRegistryPath = path.join(root, SSOT_REGISTRY_PATH);
  if (!fs.existsSync(ssotRegistryPath)) {
    violations.push(`${SSOT_REGISTRY_PATH}: canonical SSOT registry is missing.`);
  } else {
    const ssotRegistry = fs.readFileSync(ssotRegistryPath, "utf8");
    if (ssotRegistry.includes(RETIRED_GASTRONOMY_TABLE)) {
      violations.push(`${SSOT_REGISTRY_PATH}: retired table ${RETIRED_GASTRONOMY_TABLE} must not be documented as a live Gastronomy SSOT.`);
    }
    if (!ssotRegistry.includes(CANONICAL_GASTRONOMY_TABLE)) {
      violations.push(`${SSOT_REGISTRY_PATH}: canonical table ${CANONICAL_GASTRONOMY_TABLE} is missing from the Gastronomy SSOT contract.`);
    }
    if (!ssotRegistry.includes(CANONICAL_GASTRONOMY_PROFILE_SERVICE)) {
      violations.push(`${SSOT_REGISTRY_PATH}: canonical Gastronomy profile service path is stale or missing.`);
    }
  }

  for (const relative of walk(root, "src", violations)) {
    let content: string;
    try {
      content = fs.readFileSync(path.join(root, relative), "utf8");
    } catch {
      violations.push(`${relative}: unreadable runtime source file (fail-closed).`);
      continue;
    }
    const inGastronomy = relative === GASTRONOMY_ROOT
      || relative.startsWith(`${GASTRONOMY_ROOT}/`);

    if (containsRetiredTable(content)) {
      violations.push(`${relative}: retired table ${RETIRED_GASTRONOMY_TABLE} is forbidden in runtime source; use ${CANONICAL_GASTRONOMY_TABLE} through the canonical core owner.`);
    }

    for (const { specifier, typeOnly } of extractModuleSpecifiers(content)) {
      if (typeOnly) continue;
      const resolved = resolveSpecifier(specifier, relative);
      if (resolved !== null) {
        const forbidden = FORBIDDEN_RESOLVED.get(resolved);
        if (forbidden) {
          violations.push(`${relative}: compatibility import ${forbidden.legacy} is forbidden for product/runtime callers. Import ${forbidden.canonical} directly.`);
        }
        if (inGastronomy && (resolved === "src/integrations" || resolved.startsWith("src/integrations/"))) {
          actualDirectRuntimeIntegrationFiles.add(relative);
          if (!ALLOWED_DIRECT_RUNTIME_INTEGRATION_FILES.has(relative)) {
            violations.push(`${relative}: new direct runtime integrations access is forbidden. Move persistence/integration ownership to core.`);
          }
        }
      } else if (inGastronomy) {
        const bare = normalize(specifier).split("${")[0];
        if (bare === "@supabase/supabase-js" || bare.startsWith("@supabase/supabase-js/")) {
          violations.push(`${relative}: direct runtime @supabase/supabase-js import is forbidden in the Gastronomy module.`);
        }
      }
    }
  }

  for (const legacyFile of ALLOWED_DIRECT_RUNTIME_INTEGRATION_FILES) {
    if (!actualDirectRuntimeIntegrationFiles.has(legacyFile)) {
      violations.push(`${legacyFile}: transitional allowlist entry is stale. Remove it from ALLOWED_DIRECT_RUNTIME_INTEGRATION_FILES in the same migration commit.`);
    }
  }

  for (const [bridgeFile, canonicalImport] of REQUIRED_CORE_BRIDGES) {
    const absolute = path.join(root, bridgeFile);
    if (!fs.existsSync(absolute)) {
      violations.push(`${bridgeFile}: required compatibility bridge is missing.`);
      continue;
    }
    const content = fs.readFileSync(absolute, "utf8");
    const canonical = resolveSpecifier(canonicalImport, bridgeFile);
    const pointsToCanonical = extractModuleSpecifiers(content)
      .some(({ specifier }) => resolveSpecifier(specifier, bridgeFile) === canonical);
    if (!pointsToCanonical) {
      violations.push(`${bridgeFile}: compatibility bridge must point one-way to ${canonicalImport}.`);
    }
  }

  for (const [surfaceFile, canonicalImport] of MODULE_LOCAL_CONTRACT_SURFACES) {
    const absolute = path.join(root, surfaceFile);
    if (!fs.existsSync(absolute)) {
      violations.push(`${surfaceFile}: required module-local contract surface is missing.`);
      continue;
    }
    const content = fs.readFileSync(absolute, "utf8");
    const canonical = resolveSpecifier(canonicalImport, surfaceFile);
    const reusesCanonical = extractModuleSpecifiers(content)
      .some(({ specifier }) => resolveSpecifier(specifier, surfaceFile) === canonical);
    if (!reusesCanonical) {
      violations.push(`${surfaceFile}: module contract surface must reuse canonical contracts from ${canonicalImport}.`);
    }
  }

  for (const retiredBridge of RETIRED_CORE_BRIDGES) {
    if (pathPresent(root, retiredBridge)) {
      violations.push(`${retiredBridge}: retired compatibility bridge was recreated.`);
    }
  }

  return violations;
}

function main(): void {
  const violations = collectViolations(process.cwd());
  if (violations.length > 0) {
    console.error("Gastronomy module boundary violations:\n");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }
  console.log(`Gastronomy module boundary valid: 0 runtime integration files; ${REQUIRED_CORE_BRIDGES.size} pure bridges enforced; ${FORBIDDEN_COMPATIBILITY_IMPORTS.size} legacy caller imports forbidden; ${MODULE_LOCAL_CONTRACT_SURFACES.size} module contract surfaces preserved; retired bridges/orphan rule/table absent; canonical SSOT registry aligned; type-only integration imports are not counted as runtime debt.`);
}

const isMain = process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) main();
