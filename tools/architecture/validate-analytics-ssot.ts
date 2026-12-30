#!/usr/bin/env tsx
import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Analytics SSOT guard (fail-closed, sem verde falso).
 *
 * Regras:
 * - caminhos aposentados não podem existir (nem como symlink quebrado);
 * - o owner canônico existe como arquivo regular e mantém os contratos
 *   obrigatórios em código real (token em comentário/string não conta);
 * - nenhum arquivo de código em src/ acessa direto as tabelas/RPCs de
 *   analytics fora do owner, em nenhuma grafia equivalente: template
 *   literal, concatenação de literais, bracket notation, optional chain,
 *   genérico aninhado, `as const`, variável inicializada com o literal,
 *   import legado relativo/com extensão/com backslash.
 * - src/ ausente, ilegível ou sem arquivos de código é violação, nunca
 *   sucesso vazio.
 */

export type Violation = {
  file: string;
  rule: string;
  detail: string;
};

const CANONICAL_SERVICE = "src/core/analytics/AnalyticsService.ts";

const RETIRED_PATHS = [
  "src/core/analytics/services/AnalyticsService.ts",
  "src/core/analytics/pages",
  "src/core/analytics/hooks",
  "src/core/analytics/config",
  "src/core/work-opportunities/services/WorkOpportunityCirculationAnalyticsService.ts",
] as const;

const CODE_FILE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i;
const EVENT_TABLES = ["analytics_events", "analytics_sessions"] as const;
const DAILY_TABLE = "analytics_daily_metrics";
const ANALYTICS_RPCS = [
  "track_analytics_event",
  "get_analytics_metrics",
  "get_recent_analytics_events",
] as const;

const REQUIRED_CANONICAL_TOKENS = [
  'analyticsDb.rpc<string>("track_analytics_event"',
  'analyticsDb.rpc<AnalyticsMetrics[]>("get_analytics_metrics"',
  'analyticsDb.rpc<RecentAnalyticsEvent[]>("get_recent_analytics_events"',
  "Promise<ServiceResult<RecentAnalyticsEvent[]>>",
  'from<AnalyticsDailyMetricsRow>("analytics_daily_metrics")',
] as const;

function normalize(path: string): string {
  return path.replace(/\\/g, "/");
}

type StringSpan = { start: number; end: number };

/**
 * Remove comentários preservando strings/templates/regex e o comprimento
 * (comentário vira espaços, quebras de linha mantidas). Retorna também os
 * spans dos trechos literais de string/template (fora de `${...}`), para
 * distinguir código real de texto citado.
 */
export function stripComments(source: string): { code: string; stringSpans: StringSpan[] } {
  const out: string[] = [];
  const stringSpans: StringSpan[] = [];
  const n = source.length;
  let i = 0;
  // Pilha de contextos: template literal aguardando o fim de `${...}`.
  const templateStack: { braceDepth: number; segmentStart: number }[] = [];
  let lastSignificant = "";

  const blank = (from: number, to: number): void => {
    for (let k = from; k < to; k += 1) out.push(source[k] === "\n" ? "\n" : " ");
  };

  while (i < n) {
    const ch = source[i];
    const next = source[i + 1] ?? "";

    if (ch === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      const stop = end === -1 ? n : end;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const start = i;
      i += 1;
      while (i < n && source[i] !== ch && source[i] !== "\n") {
        if (source[i] === "\\") i += 1;
        i += 1;
      }
      i = Math.min(i + 1, n);
      stringSpans.push({ start, end: i });
      out.push(source.slice(start, i));
      lastSignificant = ch;
      continue;
    }
    if (ch === "`") {
      // Template: copia segmentos literais; `${...}` volta ao modo código.
      let segmentStart = i;
      i += 1;
      let closed = false;
      while (i < n) {
        if (source[i] === "\\") {
          i += 2;
          continue;
        }
        if (source[i] === "`") {
          i += 1;
          closed = true;
          break;
        }
        if (source[i] === "$" && source[i + 1] === "{") {
          stringSpans.push({ start: segmentStart, end: i + 2 });
          out.push(source.slice(segmentStart, i + 2));
          templateStack.push({ braceDepth: 1, segmentStart: -1 });
          i += 2;
          segmentStart = -1;
          break;
        }
        i += 1;
      }
      if (closed) {
        stringSpans.push({ start: segmentStart, end: i });
        out.push(source.slice(segmentStart, i));
        lastSignificant = "`";
      } else if (segmentStart !== -1) {
        // Template não fechado até EOF: trata o resto como literal.
        stringSpans.push({ start: segmentStart, end: n });
        out.push(source.slice(segmentStart, n));
        i = n;
      }
      continue;
    }
    if (ch === "/" && next !== "" && /[(,=:[!&|?{};+\-*%<>^~]/.test(lastSignificant || "(")) {
      // Regex literal provável: copia verbatim (não confundir com comentário).
      const start = i;
      i += 1;
      let inClass = false;
      let closed = false;
      while (i < n && source[i] !== "\n") {
        if (source[i] === "\\") {
          i += 2;
          continue;
        }
        if (source[i] === "[") inClass = true;
        else if (source[i] === "]") inClass = false;
        else if (source[i] === "/" && !inClass) {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (closed) {
        while (i < n && /[a-z]/i.test(source[i])) i += 1;
        out.push(source.slice(start, i));
        lastSignificant = "/";
        continue;
      }
      i = start; // não era regex; cai para cópia comum
    }
    if (templateStack.length > 0 && (ch === "{" || ch === "}")) {
      const top = templateStack[templateStack.length - 1];
      if (ch === "{") top.braceDepth += 1;
      else {
        top.braceDepth -= 1;
        if (top.braceDepth === 0) {
          templateStack.pop();
          // Retoma o template a partir do `}` como novo segmento literal.
          let segmentStart = i;
          i += 1;
          let closed = false;
          while (i < n) {
            if (source[i] === "\\") {
              i += 2;
              continue;
            }
            if (source[i] === "`") {
              i += 1;
              closed = true;
              break;
            }
            if (source[i] === "$" && source[i + 1] === "{") {
              stringSpans.push({ start: segmentStart, end: i + 2 });
              out.push(source.slice(segmentStart, i + 2));
              templateStack.push({ braceDepth: 1, segmentStart: -1 });
              i += 2;
              segmentStart = -1;
              break;
            }
            i += 1;
          }
          if (closed) {
            stringSpans.push({ start: segmentStart, end: i });
            out.push(source.slice(segmentStart, i));
            lastSignificant = "`";
          } else if (segmentStart !== -1) {
            stringSpans.push({ start: segmentStart, end: n });
            out.push(source.slice(segmentStart, n));
            i = n;
          }
          continue;
        }
      }
    }
    out.push(ch);
    if (!/\s/.test(ch)) lastSignificant = ch;
    i += 1;
  }

  return { code: out.join(""), stringSpans };
}

const STRING_LITERAL = String.raw`(?:'([^'\\\n]*)'|"([^"\\\n]*)"|\`([^\`$\\]*)\`)`;

/**
 * Normaliza grafias equivalentes para uma forma canônica escaneável:
 * concatenação de literais vira um literal só, bracket notation vira
 * acesso com ponto e optional chain some.
 */
export function normalizeCode(code: string): string {
  let current = code;
  const concat = new RegExp(`${STRING_LITERAL}\\s*\\+\\s*${STRING_LITERAL}`, "g");
  for (let round = 0; round < 16; round += 1) {
    const next = current.replace(
      concat,
      (_m, a1, a2, a3, b1, b2, b3) =>
        `'${a1 ?? a2 ?? a3 ?? ""}${b1 ?? b2 ?? b3 ?? ""}'`,
    );
    if (next === current) break;
    current = next;
  }
  current = current
    .replace(/\?\.\s*\(/g, "(")
    .replace(/\?\.\s*\[/g, "[")
    .replace(/\?\./g, ".")
    .replace(/\[\s*(['"`])(from|rpc)\1\s*\]/g, ".$2");
  return current;
}

const GENERIC_ARGS = String.raw`(?:\s*<(?:[^<>]|<(?:[^<>]|<[^<>]*>)*>)*>)?`;

function directCallPattern(method: "from" | "rpc", names: readonly string[]): RegExp {
  return new RegExp(
    String.raw`\b${method}${GENERIC_ARGS}\s*\(\s*\(?\s*(['"\`])(${names.join("|")})\1`,
    "g",
  );
}

function countMatches(code: string, pattern: RegExp): number {
  return [...code.matchAll(pattern)].length;
}

/** Variáveis inicializadas direto com um literal proibido e usadas na chamada. */
function indirectCallCount(
  code: string,
  method: "from" | "rpc",
  names: readonly string[],
): number {
  const decl = new RegExp(
    String.raw`\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*(['"\`])(${names.join("|")})\2\s*(?:as\s+const)?\s*[;,)]`,
    "g",
  );
  let total = 0;
  for (const match of code.matchAll(decl)) {
    const ident = match[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    total += countMatches(
      code,
      new RegExp(String.raw`\b${method}${GENERIC_ARGS}\s*\(\s*\(?\s*${ident}\b`, "g"),
    );
  }
  return total;
}

const LEGACY_WRAPPER_SPECIFIER =
  /(?:^|\/)services\/AnalyticsService(?:\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs))?$/;

function hasLegacyWrapperReference(normalized: string): boolean {
  // Literal com escapes permitidos: caminho com backslash escapado
  // ("..\\core\\analytics\\...") precisa ser enxergado e normalizado.
  const literal =
    /'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g;
  for (const match of normalized.matchAll(literal)) {
    const value = (match[1] ?? match[2] ?? match[3] ?? "")
      .replace(/\\+/g, "/")
      .split(/[?#]/)[0];
    if (LEGACY_WRAPPER_SPECIFIER.test(value)) return true;
  }
  return false;
}

/** Escaneia o conteúdo de um arquivo de src/ (rel já normalizado com `/`). */
export function scanSourceContent(rel: string, content: string): Violation[] {
  const violations: Violation[] = [];
  const { code } = stripComments(content);
  const normalized = normalizeCode(code);

  if (hasLegacyWrapperReference(normalized)) {
    violations.push({
      file: rel,
      rule: "legacy analytics wrapper import",
      detail: "Import must target the canonical AnalyticsService/barrel instead of the retired wrapper.",
    });
  }

  const eventCount =
    countMatches(normalized, directCallPattern("from", EVENT_TABLES)) +
    indirectCallCount(normalized, "from", EVENT_TABLES);
  if (eventCount > 0) {
    violations.push({
      file: rel,
      rule: "direct analytics event/session table access",
      detail: `${eventCount} direct table access(es); events must use canonical RPC contracts.`,
    });
  }

  if (rel !== CANONICAL_SERVICE) {
    const dailyCount =
      countMatches(normalized, directCallPattern("from", [DAILY_TABLE])) +
      indirectCallCount(normalized, "from", [DAILY_TABLE]);
    if (dailyCount > 0) {
      violations.push({
        file: rel,
        rule: "direct analytics daily metrics access",
        detail: `${dailyCount} direct read(s); daily metrics belong to ${CANONICAL_SERVICE}.`,
      });
    }

    const rpcCount =
      countMatches(normalized, directCallPattern("rpc", ANALYTICS_RPCS)) +
      indirectCallCount(normalized, "rpc", ANALYTICS_RPCS);
    if (rpcCount > 0) {
      violations.push({
        file: rel,
        rule: "direct platform analytics RPC access",
        detail: `${rpcCount} direct analytics RPC call(s); use the canonical AnalyticsService.`,
      });
    }
  }

  return violations;
}

/** Tokens obrigatórios precisam existir em código, não em comentário/string. */
export function canonicalContractDrift(content: string): Violation[] {
  const { code, stringSpans } = stripComments(content);
  const violations: Violation[] = [];
  for (const token of REQUIRED_CANONICAL_TOKENS) {
    let foundInCode = false;
    let from = 0;
    for (;;) {
      const idx = code.indexOf(token, from);
      if (idx === -1) break;
      if (!stringSpans.some((span) => idx >= span.start && idx < span.end)) {
        foundInCode = true;
        break;
      }
      from = idx + 1;
    }
    if (!foundInCode) {
      violations.push({
        file: CANONICAL_SERVICE,
        rule: "canonical analytics contract drift",
        detail: `Missing required token in code (comment/string does not count): ${token}`,
      });
    }
  }
  return violations;
}

function pathPresence(root: string, rel: string): "absent" | "present" | "error" {
  try {
    lstatSync(join(root, rel));
    return "present";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "absent" : "error";
  }
}

function walk(root: string, dir: string, out: string[], violations: Violation[]): void {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    violations.push({
      file: normalize(relative(root, dir)) || ".",
      rule: "unreadable source directory",
      detail: `Cannot list directory (fail-closed): ${(error as Error).message}`,
    });
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    const rel = normalize(relative(root, full));
    if (entry.isSymbolicLink()) {
      // statSync segue o link: quebrado lança; diretório linkado não é
      // seguido (esconderia árvore fora do scan); arquivo linkado é
      // escaneado pelo conteúdo que o bundler seguiria.
      let target;
      try {
        target = statSync(full);
      } catch {
        violations.push({
          file: rel,
          rule: "broken symlink in src",
          detail: "Symlink target cannot be resolved (fail-closed).",
        });
        continue;
      }
      if (target.isDirectory()) {
        violations.push({
          file: rel,
          rule: "symlinked directory in src",
          detail: "Directory symlinks are not followed by the SSOT scan (fail-closed).",
        });
        continue;
      }
      if (CODE_FILE.test(entry.name)) out.push(full);
      continue;
    }
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue;
      walk(root, full, out, violations);
      continue;
    }
    if (entry.isFile() && CODE_FILE.test(entry.name)) out.push(full);
  }
}

export function collectViolations(root: string): Violation[] {
  const violations: Violation[] = [];

  for (const retiredPath of RETIRED_PATHS) {
    const presence = pathPresence(root, retiredPath);
    if (presence !== "absent") {
      violations.push({
        file: retiredPath,
        rule: "retired analytics path recreated",
        detail:
          presence === "present"
            ? "This path was retired during G4 Analytics SSOT consolidation (symlinks count)."
            : "Cannot verify retired path absence (fail-closed).",
      });
    }
  }

  const canonicalPresence = pathPresence(root, CANONICAL_SERVICE);
  if (canonicalPresence !== "present") {
    violations.push({
      file: CANONICAL_SERVICE,
      rule: "canonical analytics owner missing",
      detail: "AnalyticsService must remain the platform analytics owner.",
    });
  } else {
    const canonicalStat = lstatSync(join(root, CANONICAL_SERVICE));
    if (!canonicalStat.isFile()) {
      violations.push({
        file: CANONICAL_SERVICE,
        rule: "canonical analytics owner is not a regular file",
        detail: "The canonical owner must be a regular file, not a symlink or directory.",
      });
    } else {
      try {
        violations.push(
          ...canonicalContractDrift(readFileSync(join(root, CANONICAL_SERVICE), "utf8")),
        );
      } catch (error) {
        violations.push({
          file: CANONICAL_SERVICE,
          rule: "canonical analytics owner unreadable",
          detail: `Cannot read canonical owner (fail-closed): ${(error as Error).message}`,
        });
      }
    }
  }

  const srcDir = join(root, "src");
  if (pathPresence(root, "src") !== "present") {
    violations.push({
      file: "src",
      rule: "source tree missing",
      detail: "src/ must exist for the analytics SSOT scan (fail-closed, no empty success).",
    });
    return violations;
  }

  const files: string[] = [];
  walk(root, srcDir, files, violations);
  if (files.length === 0) {
    violations.push({
      file: "src",
      rule: "source tree empty",
      detail: "No code files found under src/ (fail-closed, no empty success).",
    });
    return violations;
  }

  for (const file of files) {
    const rel = normalize(relative(root, file));
    let content: string;
    try {
      content = readFileSync(file, "utf8");
    } catch (error) {
      violations.push({
        file: rel,
        rule: "unreadable source file",
        detail: `Cannot read file (fail-closed): ${(error as Error).message}`,
      });
      continue;
    }
    violations.push(...scanSourceContent(rel, content));
  }

  return violations;
}

function main(): void {
  const violations = collectViolations(process.cwd());
  if (violations.length === 0) {
    console.log("✅ Analytics SSOT validado: owner único e sem bypass de persistence.");
    return;
  }
  console.error(`❌ Analytics SSOT: ${violations.length} desvio(s) encontrado(s).`);
  for (const violation of violations) {
    console.error(`- ${violation.file} | ${violation.rule}`);
    console.error(`  ${violation.detail}`);
  }
  process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
