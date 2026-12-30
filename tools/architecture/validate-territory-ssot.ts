#!/usr/bin/env tsx

/**
 * Territory SSOT gate (fail-closed).
 *
 * core/location owns structural geography; core/territorial owns groups and
 * visibility orchestration; geospatial owns boundary enrichment only;
 * hardened Edge Functions are explicit backend gateways; legacy group
 * repository paths are fully retired.
 *
 * Onda 322B: the previous gate only saw the exact spelling. It matched
 * `.from("territorial_groups")` literally, so `.from('territorial_group_members'
 * as never)` in LocationGeocodingService (real code, outside the owner)
 * passed green, as did template/concat/bracket/optional-chain/variable/
 * nested-generic/comment spellings, relative retired imports, `.mts`/`.mjs`
 * files, symlinks, and contract tokens mentioned only in comments/strings.
 * Missing roots/files also passed (walk returned []).
 *
 * This rewrite tokenizes first (comments dropped, string/template literals
 * become placeholders carrying their value, literal concatenation collapses),
 * so a mention in a comment/string neither violates nor satisfies a
 * contract, and equivalent spellings are judged by meaning, not spelling.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TERRITORIAL_OWNER_ROOT = "src/core/territorial/";
const RUNTIME_ROOTS = ["src", "supabase/functions"] as const;

const RETIRED_IMPORT_TARGETS: Record<string, string> = {
  "src/core/location/repositories/createTerritorialGroupRepository":
    "retired territorial-group repository import from core/location is forbidden. Consume @/core/territorial instead.",
  "src/core/location/services/TerritorialGroupsReadService":
    "retired TerritorialGroupsReadService import is forbidden. Consume @/core/territorial instead.",
};

const RETIRED_LOCATION_GROUP_FILES = [
  "src/core/location/hooks/useTerritorialGroups.ts",
  "src/core/location/services/SelectorTerritoryService.ts",
  "src/core/location/services/TerritorialGroupsReadService.ts",
  "src/core/location/repositories/ITerritorialGroupRepository.ts",
  "src/core/location/repositories/TerritorialGroupRepositorySupabase.ts",
  "src/core/location/repositories/createTerritorialGroupRepository.ts",
] as const;

const TERRITORIAL_BACKEND_GROUP_GATEWAYS = new Set([
  "supabase/functions/territorial-get-tree/index.ts",
  "supabase/functions/territorial-update-group-visibility/index.ts",
  "supabase/functions/territory-ai-content/index.ts",
  "supabase/functions/admin-highlights-rpc/index.ts",
]);
const HIGHLIGHTS_TERRITORY_READ_GATEWAY =
  "supabase/functions/admin-highlights-rpc/index.ts";
const GROUP_VISIBILITY_EDGE =
  "supabase/functions/territorial-update-group-visibility/index.ts";
const LOCATION_VISIBILITY_EDGE =
  "supabase/functions/territorial-update-location-visibility/index.ts";
const LOCATION_STRUCTURAL_WRITER =
  "src/core/location/services/LocationAdminService.ts";
const LOCATION_BOUNDARY_WRITER =
  "src/core/geospatial/repositories/GeospatialRepositorySupabase.ts";

const LOCATION_TYPES = "src/core/location/types/index.ts";
const LOCATION_BARREL = "src/core/location/index.ts";
const LANDING_SERVICE = "src/core/landing/services/LandingService.ts";
const TERRITORIAL_LANDING_ADAPTER =
  "src/core/landing/services/territorialLanding.queries.ts";
const TERRITORIAL_CONTRACTS = "src/core/territorial/contracts";

const LOCATION_OWNER_ROOTS = ["src/core/location/", "src/core/territorial/"];
const LEGACY_LOCATION_READERS = new Set([
  "supabase/functions/_shared/mobilityCreationAuthorization.ts",
  "supabase/functions/admin-highlights-rpc/index.ts",
  "supabase/functions/admin-rollout-rpc/index.ts",
  "supabase/functions/mobility-pricing-rpc/index.ts",
  "supabase/functions/territorial-get-tree/index.ts",
  "supabase/functions/territory-ai-content/index.ts",
]);
const LOCATION_BOUNDARY_READERS = new Set([
  "src/core/geospatial/repositories/GeospatialRepositorySupabase.ts",
  "src/core/geospatial/services/BoundaryService.ts",
]);

const GROUP_TABLES = new Set(["territorial_groups", "territorial_group_members"]);
const CODE_FILE_RE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

export type TableWriteOperation = "insert" | "update" | "upsert" | "delete";
const WRITE_METHODS = new Set<string>(["insert", "update", "upsert", "delete"]);

export function isRuntimeCodeFile(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, "/");
  return (
    CODE_FILE_RE.test(normalized) &&
    !normalized.includes("/__tests__/") &&
    !/\.(?:test|spec)\.[^.]+$/.test(normalized)
  );
}

/* ------------------------------------------------------------------ */
/* Tokenizer: comments dropped, literals -> placeholders with value.  */
/* ------------------------------------------------------------------ */

const PH = (index: number) => `\u0001${index}\u0002`;
const PH_RE = /\u0001(\d+)\u0002/;

interface Tokenized {
  code: string;
  literals: (string | null)[];
}

function unescapeLiteral(raw: string): string {
  return raw.replace(
    /\\(x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|.)/gs,
    (_m, esc: string) => {
      if (esc.startsWith("x")) return String.fromCharCode(parseInt(esc.slice(1), 16));
      if (esc.startsWith("u{")) return String.fromCodePoint(parseInt(esc.slice(2, -1), 16));
      if (esc.startsWith("u")) return String.fromCharCode(parseInt(esc.slice(1), 16));
      const simple: Record<string, string> = {
        n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0",
      };
      return simple[esc] ?? esc;
    },
  );
}

let tokenizeCache: { content: string; result: Tokenized } | null = null;

function tokenize(content: string): Tokenized {
  if (tokenizeCache && tokenizeCache.content === content) return tokenizeCache.result;
  const result = tokenizeUncached(content);
  tokenizeCache = { content, result };
  return result;
}

function tokenizeUncached(content: string): Tokenized {
  const literals: (string | null)[] = [];
  let code = "";
  let tail = "";
  let i = 0;
  const n = content.length;
  const append = (text: string) => {
    code += text;
    tail = (tail + text).slice(-32);
  };
  const pushLiteral = (value: string | null) => {
    literals.push(value);
    append(PH(literals.length - 1));
  };
  const prevSignificant = () => {
    const trimmed = tail.replace(/\s+$/, "");
    return trimmed.length ? trimmed[trimmed.length - 1] : "";
  };

  while (i < n) {
    const ch = content[i];
    const next = content[i + 1] ?? "";

    if (ch === "/" && next === "/") {
      while (i < n && content[i] !== "\n") i++;
      append(" ");
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < n && !(content[i] === "*" && content[i + 1] === "/")) i++;
      i = Math.min(n, i + 2);
      append(" ");
      continue;
    }
    if (ch === "'" || ch === '"') {
      let raw = "";
      i++;
      while (i < n && content[i] !== ch) {
        if (content[i] === "\\") {
          raw += content[i] + (content[i + 1] ?? "");
          i += 2;
        } else {
          raw += content[i];
          i++;
        }
      }
      i++;
      pushLiteral(unescapeLiteral(raw));
      continue;
    }
    if (ch === "`") {
      let raw = "";
      let dynamic = false;
      i++;
      while (i < n && content[i] !== "`") {
        if (content[i] === "\\") {
          raw += content[i] + (content[i + 1] ?? "");
          i += 2;
        } else if (content[i] === "$" && content[i + 1] === "{") {
          dynamic = true;
          let depth = 0;
          while (i < n) {
            const c = content[i];
            if (c === "{") depth++;
            else if (c === "}") {
              depth--;
              if (depth === 0) {
                i++;
                break;
              }
            } else if (c === "'" || c === '"' || c === "`") {
              const quote = c;
              i++;
              while (i < n && content[i] !== quote) {
                if (content[i] === "\\") i++;
                i++;
              }
            }
            i++;
          }
        } else {
          raw += content[i];
          i++;
        }
      }
      i++;
      pushLiteral(dynamic ? null : unescapeLiteral(raw));
      continue;
    }
    if (ch === "/") {
      // Regex literal vs division: a regex can only start where a value is
      // expected. Mask it so quotes/brackets inside cannot confuse parsing.
      const prev = prevSignificant();
      const keywordBefore = /(?:return|typeof|case|in|of|new|delete|void|yield|await)$/.test(
        tail.replace(/\s+$/, ""),
      );
      if (prev === "" || "(,=:[!&|?{};+-*%<>^~".includes(prev) || keywordBefore) {
        let inClass = false;
        i++;
        let closed = false;
        while (i < n && content[i] !== "\n") {
          const c = content[i];
          if (c === "\\") i++;
          else if (c === "[") inClass = true;
          else if (c === "]") inClass = false;
          else if (c === "/" && !inClass) {
            closed = true;
            i++;
            break;
          }
          i++;
        }
        if (closed) {
          while (i < n && /[a-z]/i.test(content[i])) i++;
          pushLiteral(null);
          continue;
        }
        append(ch);
        continue;
      }
    }
    append(ch);
    i++;
  }

  // Collapse literal concatenation: "a" + "b" (+ `c`) -> one literal.
  let collapsed = code;
  for (;;) {
    let changed = false;
    collapsed = collapsed.replace(
      /(\u0001\d+\u0002)(?:\s*\+\s*(\u0001\d+\u0002))+/g,
      (whole) => {
        const parts = [...whole.matchAll(/\u0001(\d+)\u0002/g)].map(
          (m) => literals[Number(m[1])],
        );
        if (parts.some((part) => part === null)) return whole;
        changed = true;
        literals.push(parts.join(""));
        return PH(literals.length - 1);
      },
    );
    if (!changed) break;
  }

  // Normalize bracket access and optional chaining: a?.["from"] -> a.from
  let normalized = collapsed.replace(/\?\.\[/g, "[");
  normalized = normalized.replace(
    /\[\s*(\u0001\d+\u0002)\s*\]/g,
    (whole, placeholder: string) => {
      const value = literals[Number(placeholder.match(PH_RE)![1])];
      return value !== null && /^[A-Za-z_$][\w$]*$/.test(value) ? `.${value}` : whole;
    },
  );
  normalized = normalized.replace(/\?\./g, ".");
  // supabase?.from?.("x") -> supabase.from.("x") -> supabase.from("x")
  normalized = normalized.replace(/([\w$\])])\.(?=\()/g, "$1");

  return { code: normalized, literals };
}

/** Literal-valued variables: const TABLE = 'locations' (as const ok). */
function literalVariables({ code, literals }: Tokenized): Map<string, string> {
  const vars = new Map<string, string>();
  const ambiguous = new Set<string>();
  const re =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*(\u0001\d+\u0002)\s*(?:as\s+const\s*)?(?=[;,)\]])/g;
  for (const match of code.matchAll(re)) {
    const value = literals[Number(match[2].match(PH_RE)![1])];
    if (value === null) continue;
    const existing = vars.get(match[1]);
    if (existing !== undefined && existing !== value) {
      vars.delete(match[1]);
      ambiguous.add(match[1]);
    } else if (!ambiguous.has(match[1])) {
      vars.set(match[1], value);
    }
  }
  return vars;
}

function resolveLiteralArg(
  argText: string,
  literals: (string | null)[],
  vars: Map<string, string>,
): string | null {
  let arg = argText.trim();
  for (;;) {
    if (arg.startsWith("(") && arg.endsWith(")")) {
      arg = arg.slice(1, -1).trim();
      continue;
    }
    const cast = arg.match(/^([\s\S]+?)\s+(?:as|satisfies)\s+[\s\S]+$/);
    if (cast) {
      arg = cast[1].trim();
      continue;
    }
    if (arg.endsWith("!")) {
      arg = arg.slice(0, -1).trim();
      continue;
    }
    break;
  }
  const placeholder = arg.match(/^\u0001(\d+)\u0002$/);
  if (placeholder) return literals[Number(placeholder[1])];
  if (/^[A-Za-z_$][\w$]*$/.test(arg)) return vars.get(arg) ?? null;
  return null;
}

function scanBalanced(code: string, start: number, open: string, close: string): number {
  let depth = 0;
  for (let i = start; i < code.length; i++) {
    if (code[i] === open) depth++;
    else if (code[i] === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/* ------------------------------------------------------------------ */
/* Import specifiers                                                  */
/* ------------------------------------------------------------------ */

function resolveSpecifier(relative: string, specifier: string): string | null {
  let spec = specifier.replace(/\\/g, "/").split(/[?#]/)[0];
  spec = spec.replace(/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, "");
  spec = spec.replace(/\/index$/, "");
  if (spec.startsWith("@/")) return `src/${spec.slice(2)}`;
  if (spec.startsWith("./") || spec.startsWith("../")) {
    const dir = path.posix.dirname(relative.replace(/\\/g, "/"));
    return path.posix.normalize(path.posix.join(dir, spec));
  }
  return null;
}

function moduleSpecifiers(relative: string, tokenized: Tokenized): string[] {
  const { code, literals } = tokenized;
  const vars = literalVariables(tokenized);
  const resolved: string[] = [];
  const add = (raw: string | null) => {
    if (raw === null) return;
    const target = resolveSpecifier(relative, raw);
    if (target) resolved.push(target);
  };
  for (const match of code.matchAll(/\bfrom\s*(\u0001\d+\u0002)/g)) {
    add(literals[Number(match[1].match(PH_RE)![1])]);
  }
  for (const match of code.matchAll(/\bimport\s+(\u0001\d+\u0002)/g)) {
    add(literals[Number(match[1].match(PH_RE)![1])]);
  }
  for (const match of code.matchAll(
    /\b(?:import|require)\s*\(\s*(\u0001\d+\u0002|[A-Za-z_$][\w$]*)\s*\)/g,
  )) {
    add(resolveLiteralArg(match[1], literals, vars));
  }
  return resolved;
}

export function findRetiredImports(relative: string, content: string): string[] {
  const found: string[] = [];
  for (const target of moduleSpecifiers(relative, tokenize(content))) {
    for (const [retired, message] of Object.entries(RETIRED_IMPORT_TARGETS)) {
      if (target === retired || target.startsWith(`${retired}/`)) {
        found.push(`${relative}: ${message}`);
      }
    }
  }
  return [...new Set(found)];
}

/* ------------------------------------------------------------------ */
/* Table chains: .from(<table>).method(...) + variable-held builders  */
/* ------------------------------------------------------------------ */

export interface TableChainMethod {
  name: string;
  firstArgLiteral: string | null;
}
export interface TableChain {
  table: string;
  methods: TableChainMethod[];
}

export function findTableChains(content: string): TableChain[] {
  const tokenized = tokenize(content);
  const { code, literals } = tokenized;
  const vars = literalVariables(tokenized);
  const chains: (TableChain & { variable: string | null })[] = [];

  for (const match of code.matchAll(/\.from\b/g)) {
    // Array.from('territorial_groups') / Buffer.from(...) are not DB access.
    const receiver = code.slice(Math.max(0, (match.index ?? 0) - 16), match.index ?? 0);
    if (/\b(?:Array|Buffer)\s*$/.test(receiver)) continue;
    let pos = (match.index ?? 0) + match[0].length;
    const skipWs = () => {
      while (pos < code.length && /\s/.test(code[pos])) pos++;
    };
    skipWs();
    if (code[pos] === "<") {
      const end = scanBalanced(code, pos, "<", ">");
      if (end === -1) continue;
      pos = end + 1;
      skipWs();
    }
    if (code[pos] !== "(") continue;
    const argEnd = scanBalanced(code, pos, "(", ")");
    if (argEnd === -1) continue;
    const table = resolveLiteralArg(code.slice(pos + 1, argEnd), literals, vars);
    if (table === null) continue;
    pos = argEnd + 1;

    const methods: TableChainMethod[] = [];
    for (;;) {
      let probe = pos;
      while (probe < code.length && /\s/.test(code[probe])) probe++;
      if (code[probe] === ")") {
        let after = probe + 1;
        while (after < code.length && /\s/.test(code[after])) after++;
        if (code[after] !== ".") break;
        probe = after;
      }
      if (code[probe] !== ".") break;
      const methodMatch = code.slice(probe).match(/^\.\s*([A-Za-z_$][\w$]*)\s*/);
      if (!methodMatch) break;
      let methodPos = probe + methodMatch[0].length;
      if (code[methodPos] === "<") {
        const end = scanBalanced(code, methodPos, "<", ">");
        if (end === -1) break;
        methodPos = end + 1;
        while (methodPos < code.length && /\s/.test(code[methodPos])) methodPos++;
      }
      if (code[methodPos] !== "(") break;
      const methodArgEnd = scanBalanced(code, methodPos, "(", ")");
      if (methodArgEnd === -1) break;
      const argsText = code.slice(methodPos + 1, methodArgEnd);
      const firstArg = argsText.split(",")[0] ?? "";
      methods.push({
        name: methodMatch[1],
        firstArgLiteral: resolveLiteralArg(firstArg, literals, vars),
      });
      pos = methodArgEnd + 1;
    }

    const before = code.slice(0, match.index ?? 0);
    const statementStart = Math.max(
      before.lastIndexOf(";"),
      before.lastIndexOf("{"),
      before.lastIndexOf("}"),
    );
    const assignment = before
      .slice(statementStart + 1)
      .match(/(?:^|[\s(,])([A-Za-z_$][\w$]*)\s*=(?!=)[^=]*$/);
    chains.push({ table, methods, variable: assignment?.[1] ?? null });
  }

  const byVariable = new Map<string, (typeof chains)[number][]>();
  for (const chain of chains) {
    if (!chain.variable) continue;
    const list = byVariable.get(chain.variable) ?? [];
    list.push(chain);
    byVariable.set(chain.variable, list);
  }
  for (const [variable, owners] of byVariable) {
    if (new Set(owners.map((owner) => owner.table)).size > 1) continue;
    const useRe = new RegExp(
      `\\b${variable}\\s*\\.\\s*(insert|update|upsert|delete|select)\\s*\\(\\s*([^)]*)\\)`,
      "g",
    );
    for (const use of code.matchAll(useRe)) {
      const firstArg = (use[2] ?? "").split(",")[0] ?? "";
      for (const owner of owners) {
        owner.methods.push({
          name: use[1],
          firstArgLiteral: resolveLiteralArg(firstArg, literals, vars),
        });
      }
    }
  }

  return chains.map(({ table, methods }) => ({ table, methods }));
}

export function findTableWrites(content: string, table: string): TableWriteOperation[] {
  const writes: TableWriteOperation[] = [];
  for (const chain of findTableChains(content)) {
    if (chain.table !== table) continue;
    for (const method of chain.methods) {
      if (WRITE_METHODS.has(method.name)) {
        writes.push(method.name as TableWriteOperation);
      }
    }
  }
  return writes;
}

export function hasCodeToken(content: string, token: string): boolean {
  return tokenize(content).code.includes(token);
}

function hasMetadataConcurrencyGuard(content: string): boolean {
  const { code, literals } = tokenize(content);
  for (const match of code.matchAll(
    /\.eq\s*\(\s*(\u0001\d+\u0002)\s*,\s*toJsonMetadata\s*\(\s*expectedMetadata\s*\)\s*\)/g,
  )) {
    if (literals[Number(match[1].match(PH_RE)![1])] === "metadata") return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Tree validation                                                    */
/* ------------------------------------------------------------------ */

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

interface RuntimeFile {
  relative: string;
  content: string;
}

function walkRuntime(
  root: string,
  relativeDir: string,
  violations: string[],
): RuntimeFile[] {
  const absoluteDir = path.join(root, relativeDir);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(absoluteDir);
  } catch {
    violations.push(
      `${relativeDir}: runtime root is missing; territory SSOT cannot be verified.`,
    );
    return [];
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    violations.push(
      `${relativeDir}: runtime root must be a real directory, not a symlink or file.`,
    );
    return [];
  }

  const files: RuntimeFile[] = [];
  const visit = (dir: string, relDir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      violations.push(`${relDir}: directory is unreadable; territory SSOT cannot be verified.`);
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relative = normalize(path.join(relDir, entry.name));
      if (entry.isSymbolicLink()) {
        if (!isRuntimeCodeFile(relative)) {
          let targetIsDir = false;
          try {
            targetIsDir = fs.statSync(fullPath).isDirectory();
          } catch {
            targetIsDir = false;
          }
          if (targetIsDir) {
            violations.push(`${relative}: symlinked directory inside a runtime root is forbidden.`);
          }
          continue;
        }
        try {
          files.push({ relative, content: fs.readFileSync(fullPath, "utf8") });
        } catch {
          violations.push(`${relative}: broken symlink to runtime code is forbidden.`);
        }
      } else if (entry.isDirectory()) {
        visit(fullPath, relative);
      } else if (entry.isFile() && isRuntimeCodeFile(relative)) {
        files.push({ relative, content: fs.readFileSync(fullPath, "utf8") });
      }
    }
  };
  visit(absoluteDir, relativeDir);
  return files;
}

function validateLocationWriter(
  relative: string,
  content: string,
  writes: TableWriteOperation[],
  violations: string[],
): void {
  if (writes.length === 0) return;

  if (relative === LOCATION_STRUCTURAL_WRITER) {
    if (!hasCodeToken(content, "TERRITORIAL_VISIBILITY_METADATA_KEYS")) {
      violations.push(
        `${relative}: structural location writer must preserve territorial visibility metadata ownership.`,
      );
    }
    if (!hasMetadataConcurrencyGuard(content)) {
      violations.push(
        `${relative}: location metadata updates must use optimistic concurrency so visibility Edge Function writes cannot be lost.`,
      );
    }
    return;
  }

  if (relative === LOCATION_BOUNDARY_WRITER) {
    if (writes.some((operation) => operation !== "update")) {
      violations.push(`${relative}: geospatial location authority is update-only.`);
    }
    if (!/\bboundary\s*:\s*boundary\s+as\s+unknown\b/.test(tokenize(content).code)) {
      violations.push(`${relative}: geospatial location writer may update boundary only.`);
    }
    return;
  }

  if (relative === LOCATION_VISIBILITY_EDGE) {
    if (writes.some((operation) => operation !== "update")) {
      violations.push(
        `${relative}: territorial location visibility authority is metadata-update-only.`,
      );
    }
    if (!/\[\s*canonicalFlag\s*\]\s*:\s*value\b/.test(tokenize(content).code)) {
      violations.push(
        `${relative}: visibility Edge Function must remain scoped to canonical metadata flags.`,
      );
    }
    return;
  }

  violations.push(
    `${relative}: direct locations mutation is forbidden. Structural CRUD belongs to ${LOCATION_STRUCTURAL_WRITER}; boundary enrichment belongs to ${LOCATION_BOUNDARY_WRITER}; territorial visibility belongs to ${LOCATION_VISIBILITY_EDGE}.`,
  );
}

export function collectViolations(root: string): string[] {
  const violations: string[] = [];

  const retiredStems = new Set<string>();
  for (const retired of RETIRED_LOCATION_GROUP_FILES) {
    const dir = path.posix.dirname(retired);
    const stem = path.posix.basename(retired).replace(/\.[^.]+$/, "");
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(path.join(root, dir));
    } catch {
      entries = [];
    }
    for (const entry of entries) {
      const entryStem = entry.replace(/\.[^.]+$/, "");
      if (entryStem.toLowerCase() === stem.toLowerCase()) {
        retiredStems.add(normalize(path.join(dir, entry)));
        violations.push(
          `${normalize(path.join(dir, entry))}: retired territorial-group artifact was recreated under core/location.`,
        );
      }
    }
  }

  const runtimeFiles = RUNTIME_ROOTS.flatMap((runtimeRoot) => {
    const files = walkRuntime(root, runtimeRoot, violations);
    if (files.length === 0) {
      violations.push(
        `${runtimeRoot}: no runtime code found; territory SSOT cannot pass on an empty scan.`,
      );
    }
    return files;
  });

  if (!runtimeFiles.some((file) => file.relative.startsWith(TERRITORIAL_OWNER_ROOT))) {
    violations.push(
      `${TERRITORIAL_OWNER_ROOT}: territorial owner has no runtime code; group ownership cannot be verified.`,
    );
  }

  const byRelative = new Map(runtimeFiles.map((file) => [file.relative, file.content]));

  for (const { relative, content } of runtimeFiles) {
    violations.push(...findRetiredImports(relative, content));

    const chains = findTableChains(content);
    const groupChains = chains.filter((chain) => GROUP_TABLES.has(chain.table));
    if (groupChains.length > 0) {
      if (relative.startsWith("src/") && !relative.startsWith(TERRITORIAL_OWNER_ROOT)) {
        violations.push(
          `${relative}: direct territorial-group table access is forbidden outside ${TERRITORIAL_OWNER_ROOT}. Delegate to the territorial owner.`,
        );
      }
      if (
        relative.startsWith("supabase/functions/") &&
        !TERRITORIAL_BACKEND_GROUP_GATEWAYS.has(relative)
      ) {
        violations.push(
          `${relative}: backend territorial-group table access is not an authorized gateway.`,
        );
      }
    }

    if (relative === HIGHLIGHTS_TERRITORY_READ_GATEWAY) {
      const writes = findTableWrites(content, "territorial_groups");
      if (writes.length > 0) {
        violations.push(`${relative}: highlights territory gateway must remain read-only.`);
      }
      const groupSelects = groupChains
        .filter((chain) => chain.table === "territorial_groups")
        .flatMap((chain) => chain.methods.filter((method) => method.name === "select"));
      if (
        groupSelects.length === 0 ||
        groupSelects.some((method) => method.firstArgLiteral !== "id")
      ) {
        violations.push(
          `${relative}: highlights territory gateway must use a minimal territorial_groups id projection.`,
        );
      }
    }

    if (relative === GROUP_VISIBILITY_EDGE) {
      const groupWrites = findTableWrites(content, "territorial_groups");
      if (
        groupWrites.length === 0 ||
        groupWrites.some((operation) => operation !== "update")
      ) {
        violations.push(`${relative}: group visibility gateway must remain update-only.`);
      }
      if (!/\[\s*canonicalFlag\s*\]\s*:\s*value\b/.test(tokenize(content).code)) {
        violations.push(
          `${relative}: group visibility gateway must remain scoped to canonical metadata flags.`,
        );
      }
    }

    validateLocationWriter(
      relative,
      content,
      findTableWrites(content, "locations"),
      violations,
    );

    if (LOCATION_BOUNDARY_READERS.has(relative)) {
      for (const chain of chains.filter((c) => c.table === "locations")) {
        const selects = chain.methods
          .filter((method) => method.name === "select")
          .map((method) => method.firstArgLiteral);
        const updatesBoundary = chain.methods.some(
          (method) => method.name === "update",
        ) && /\.update\s*\(\s*\{[^}]*\bboundary\s*:/.test(tokenize(content).code);
        const boundaryScoped =
          (selects.includes("boundary") || updatesBoundary) &&
          selects.every(
            (projection) =>
              projection === "boundary" ||
              (projection === "id" && updatesBoundary),
          );
        if (!boundaryScoped) {
          violations.push(
            `${relative}: geospatial boundary authority may access locations only boundary-scoped (select("boundary") or update({ boundary })); delegate any other locations read to the core/location owner.`,
          );
        }
      }
    }

    if (
      chains.some((chain) => chain.table === "locations") &&
      !LOCATION_OWNER_ROOTS.some((root) => relative.startsWith(root)) &&
      !LEGACY_LOCATION_READERS.has(relative) &&
      !LOCATION_BOUNDARY_READERS.has(relative)
    ) {
      violations.push(
        `${relative}: direct locations read is forbidden outside the core/location owner. Delegate to createLocationRepository() (lean projection, complete pagination, error throws) instead of reading the table directly.`,
      );
    }

    if (
      relative.startsWith("src/core/location/") &&
      /territorial[-_]?group/i.test(path.posix.basename(relative)) &&
      !retiredStems.has(relative)
    ) {
      violations.push(
        `${relative}: territorial-group artifact under core/location is forbidden; group ownership belongs to core/territorial.`,
      );
    }
  }

  for (const gateway of TERRITORIAL_BACKEND_GROUP_GATEWAYS) {
    let stat: fs.Stats | null = null;
    try {
      stat = fs.lstatSync(path.join(root, gateway));
    } catch {
      stat = null;
    }
    if (!stat || !stat.isFile()) {
      violations.push(`${gateway}: authorized territorial backend gateway is missing.`);
    }
  }

  const locationTypes = byRelative.get(LOCATION_TYPES);
  if (locationTypes === undefined) {
    violations.push(`${LOCATION_TYPES}: location contracts file is missing.`);
  } else {
    const { code } = tokenize(locationTypes);
    if (/\b(?:interface|type|enum|class)\s+TerritorialGroup\b/.test(code)) {
      violations.push(
        `${LOCATION_TYPES}: TerritorialGroup must not be declared by core/location.`,
      );
    }
    if (/\b(?:const|let|var|enum)\s+TERRITORIAL_GROUP_STATUS\b/.test(code)) {
      violations.push(
        `${LOCATION_TYPES}: territorial group status must be owned by core/territorial.`,
      );
    }
    if (
      !moduleSpecifiers(LOCATION_TYPES, tokenize(locationTypes)).includes(
        TERRITORIAL_CONTRACTS,
      )
    ) {
      violations.push(
        `${LOCATION_TYPES}: temporary group compatibility types must re-export core/territorial contracts.`,
      );
    }
  }

  const locationBarrel = byRelative.get(LOCATION_BARREL);
  if (locationBarrel === undefined) {
    violations.push(`${LOCATION_BARREL}: location public API barrel is missing.`);
  } else if (
    /\b(?:TerritorialGroupRepository|createTerritorialGroupRepository)\b/.test(
      tokenize(locationBarrel).code,
    )
  ) {
    violations.push(
      `${LOCATION_BARREL}: location public API must not export territorial-group persistence.`,
    );
  }

  if (!byRelative.has(TERRITORIAL_LANDING_ADAPTER)) {
    violations.push(
      `${TERRITORIAL_LANDING_ADAPTER}: canonical Landing territorial adapter is missing.`,
    );
  }
  const landingService = byRelative.get(LANDING_SERVICE);
  if (landingService === undefined) {
    violations.push(`${LANDING_SERVICE}: Landing service is missing.`);
  } else if (
    !moduleSpecifiers(LANDING_SERVICE, tokenize(landingService)).includes(
      TERRITORIAL_LANDING_ADAPTER.replace(/\.ts$/, ""),
    )
  ) {
    violations.push(
      `${LANDING_SERVICE}: territorial Landing exports must come from territorialLanding.queries.`,
    );
  }

  for (const legacyReader of LEGACY_LOCATION_READERS) {
    const content = byRelative.get(legacyReader);
    if (
      content === undefined ||
      !findTableChains(content).some((chain) => chain.table === "locations")
    ) {
      console.warn(
        `Territory SSOT warning: ${legacyReader} no longer reads locations directly; remove it from LEGACY_LOCATION_READERS (monotonic allowlist).`,
      );
    }
  }
  for (const boundaryReader of LOCATION_BOUNDARY_READERS) {
    const content = byRelative.get(boundaryReader);
    if (
      content === undefined ||
      !findTableChains(content).some((chain) => chain.table === "locations")
    ) {
      console.warn(
        `Territory SSOT warning: ${boundaryReader} no longer accesses locations; remove it from LOCATION_BOUNDARY_READERS.`,
      );
    }
  }

  return [...new Set(violations)];
}

function main(): void {
  const violations = collectViolations(process.cwd());
  if (violations.length > 0) {
    console.error("Territory SSOT violations:\n");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }
  console.log(
    "Territory SSOT valid: core/location owns structural geography and locations reads (legacy readers allowlisted, monotonic); core/territorial owns groups and visibility orchestration; geospatial owns boundary enrichment only (boundary readers are explicit authority, boundary-scoped); hardened Edge Functions are explicit backend gateways; legacy group repository paths are fully retired.",
  );
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) main();
