#!/usr/bin/env tsx

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_ROOT = "src";
const BUSINESS_ROOT = "src/modules/business";
const BUSINESS_OWNER_ROOT = "src/core/business/";
const BUSINESS_CORE_ROOT = "src/core/business";
const BUSINESS_CREATE_HOOK = "src/modules/business/hooks/useBusinessCreateMultiProfile.ts";
const BUSINESS_ANALYTICS_SERVICE = "src/core/business/services/business-analytics.service.ts";
const INTEGRATIONS_ROOT = "src/integrations";
const SUPABASE_PACKAGE = "@supabase/supabase-js";
const BUSINESS_DATA_TABLES = new Set(["business_data", "public.business_data"]);
const MUTATION_METHODS = new Set(["insert", "update", "upsert", "delete"]);

const CODE_FILE_RE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const TEST_FILE_RE = /\.(?:test|spec)\.[^.]+$/;
const TYPE_ONLY_IMPORT_RE = /import\s+type\s+[\s\S]*?from\s+["'][^"']+["'];?/g;

const RETIRED_PUBLIC_SNAPSHOT_BRIDGES = [
  "src/modules/business/public/types/publicSnapshots.ts",
  "src/modules/business/public/services/PublicSnapshotRpcService.ts",
] as const;

const RETIRED_BUSINESS_ANALYTICS_MARKERS = [
  "business_views",
  "get_business_views_summary",
  "get_business_views_last_7_days",
] as const;

// ---------------------------------------------------------------------------
// Lexer: mask comments (positions preserved) and record string literal spans,
// so patterns inside comments/strings never count as code and comments can
// never hide real code. Unterminated '...'/"..." ends at the newline (JS
// strings cannot span lines; this also bounds JSX-text apostrophes).
// ---------------------------------------------------------------------------

export interface StringSpan {
  start: number;
  end: number; // exclusive, after closing quote
  quote: string;
  value: string | null; // cooked value; null for templates with expressions
}

export interface LexedSource {
  code: string; // comments masked with spaces, strings intact
  blanked: string; // comments masked and string contents blanked
  strings: StringSpan[];
}

function cookString(raw: string): string {
  return raw.replace(/\\(x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|.)/g, (_m, esc: string) => {
    if (esc.startsWith("x")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    if (esc.startsWith("u{")) return String.fromCodePoint(parseInt(esc.slice(2, -1), 16));
    if (esc.startsWith("u")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", "0": "\0" };
    return map[esc] ?? esc;
  });
}

export function lexSource(content: string): LexedSource {
  const out = content.split("");
  const strings: StringSpan[] = [];
  const blank = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (out[i] !== "\n") out[i] = " ";
  };
  let i = 0;
  let prevSignificant = "";

  while (i < content.length) {
    const ch = content[i];
    const next = content[i + 1] ?? "";

    if (ch === "/" && next === "/") {
      const end = content.indexOf("\n", i);
      blank(i, end === -1 ? content.length : end);
      i = end === -1 ? content.length : end;
      continue;
    }
    if (ch === "/" && next === "*") {
      const close = content.indexOf("*/", i + 2);
      const end = close === -1 ? content.length : close + 2;
      blank(i, end);
      i = end;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const start = i;
      i++;
      let raw = "";
      while (i < content.length && content[i] !== ch && content[i] !== "\n") {
        if (content[i] === "\\") {
          raw += content.slice(i, i + 2);
          i += 2;
        } else {
          raw += content[i];
          i++;
        }
      }
      if (content[i] === ch) i++;
      strings.push({ start, end: i, quote: ch, value: cookString(raw) });
      prevSignificant = ch;
      continue;
    }
    if (ch === "`") {
      const start = i;
      i++;
      let raw = "";
      let hasExpr = false;
      while (i < content.length) {
        const c = content[i];
        if (c === "\\") {
          raw += content.slice(i, i + 2);
          i += 2;
        } else if (c === "`") {
          i++;
          break;
        } else if (c === "$" && content[i + 1] === "{") {
          hasExpr = true;
          let depth = 1;
          i += 2;
          while (i < content.length && depth > 0) {
            const e = content[i];
            if (e === "{") depth++;
            else if (e === "}") depth--;
            else if (e === "'" || e === '"' || e === "`") {
              const q = e;
              i++;
              while (i < content.length && content[i] !== q && (q === "`" || content[i] !== "\n")) {
                if (content[i] === "\\") i++;
                i++;
              }
            } else if (e === "/" && content[i + 1] === "/") {
              const end = content.indexOf("\n", i);
              blank(i, end === -1 ? content.length : end);
              i = (end === -1 ? content.length : end) - 1;
            } else if (e === "/" && content[i + 1] === "*") {
              const close = content.indexOf("*/", i + 2);
              const end = close === -1 ? content.length : close + 2;
              blank(i, end);
              i = end - 1;
            }
            i++;
          }
        } else {
          raw += c;
          i++;
        }
      }
      strings.push({ start, end: i, quote: "`", value: hasExpr ? null : cookString(raw) });
      prevSignificant = "`";
      continue;
    }
    if (ch === "/" && /[=(:,[!&|?{};+\-*%<>^~]/.test(prevSignificant || "=")) {
      // Possible regex literal: skip to its closing slash so a // or /* or
      // quote inside it cannot corrupt lexing. Bail out at newline.
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < content.length && content[j] !== "\n") {
        const c = content[j];
        if (c === "\\") j++;
        else if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) {
          closed = true;
          break;
        }
        j++;
      }
      if (closed) {
        prevSignificant = "/";
        i = j + 1;
        continue;
      }
    }
    if (!/\s/.test(ch)) prevSignificant = ch;
    i++;
  }

  const code = out.join("");
  const blankedChars = code.split("");
  for (const span of strings) {
    for (let k = span.start + 1; k < span.end - 1; k++) {
      if (blankedChars[k] !== "\n") blankedChars[k] = " ";
    }
  }
  return { code, blanked: blankedChars.join(""), strings };
}

// ---------------------------------------------------------------------------
// String expression evaluation: literals, templates, concatenation, casts,
// parentheses, and identifiers/member accesses bound to literal values.
// ---------------------------------------------------------------------------

function splitTopLevel(expr: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      i++;
      while (i < expr.length && expr[i] !== ch) {
        if (expr[i] === "\\") i++;
        i++;
      }
    } else if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    else if (ch === separator && depth === 0) {
      parts.push(expr.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(expr.slice(start));
  return parts;
}

export function evalStringExpr(
  expr: string,
  bindings: ReadonlyMap<string, string>,
): string | null {
  let text = expr.trim();
  for (;;) {
    const cast = /^([\s\S]+?)\s+(?:as|satisfies)\s+[\w$.<>[\]|& ]+$/.exec(text);
    if (cast && !cast[1].includes("(")) {
      text = cast[1].trim();
      continue;
    }
    if (text.endsWith("!") && !text.endsWith("!=")) {
      text = text.slice(0, -1).trim();
      continue;
    }
    break;
  }
  const parts = splitTopLevel(text, "+");
  if (parts.length > 1) {
    let joined = "";
    for (const part of parts) {
      const value = evalStringExpr(part, bindings);
      if (value === null) return null;
      joined += value;
    }
    return joined;
  }
  if (text.startsWith("(") && text.endsWith(")")) {
    return evalStringExpr(text.slice(1, -1), bindings);
  }
  const literal = /^(['"])([\s\S]*)\1$/.exec(text);
  if (literal) return cookString(literal[2]);
  if (text.startsWith("`") && text.endsWith("`")) {
    const inner = text.slice(1, -1);
    let result = "";
    let rest = inner;
    for (;;) {
      const hole = rest.indexOf("${");
      if (hole === -1) return result + cookString(rest);
      result += cookString(rest.slice(0, hole));
      let depth = 1;
      let j = hole + 2;
      while (j < rest.length && depth > 0) {
        if (rest[j] === "{") depth++;
        else if (rest[j] === "}") depth--;
        j++;
      }
      if (depth !== 0) return null;
      const value = evalStringExpr(rest.slice(hole + 2, j - 1), bindings);
      if (value === null) return null;
      result += value;
      rest = rest.slice(j);
    }
  }
  if (/^[A-Za-z_$][\w$]*$/.test(text)) return bindings.get(text) ?? null;
  const member = /^([A-Za-z_$][\w$]*)\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*(['"])([^'"]*)\3\s*\])$/.exec(text);
  if (member) return bindings.get(`${member[1]}.${member[2] ?? member[4]}`) ?? null;
  return null;
}

/** Capture an expression starting at `start` until a top-level stop char. */
function captureExpr(code: string, start: number, stopChars: string): { expr: string; end: number } {
  let depth = 0;
  let i = start;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      i++;
      while (i < code.length && code[i] !== ch && (ch === "`" || code[i] !== "\n")) {
        if (code[i] === "\\") i++;
        else if (ch === "`" && code[i] === "$" && code[i + 1] === "{") {
          let brace = 1;
          i += 2;
          while (i < code.length && brace > 0) {
            if (code[i] === "{") brace++;
            else if (code[i] === "}") brace--;
            i++;
          }
          continue;
        }
        i++;
      }
      i++;
      continue;
    }
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) {
      if (depth === 0) break;
      depth--;
    } else if (depth === 0 && stopChars.includes(ch)) break;
    i++;
  }
  return { expr: code.slice(start, i), end: i };
}

function insideStringSpan(spans: readonly StringSpan[], index: number): boolean {
  return spans.some((span) => index >= span.start && index < span.end);
}

export function collectLiteralBindings(
  code: string,
  strings: readonly StringSpan[] = [],
): Map<string, string> {
  const bindings = new Map<string, string>();
  const poisoned = new Set<string>();
  for (let pass = 0; pass < 4; pass++) {
    const declRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=(?![=>])/g;
    for (const match of code.matchAll(declRe)) {
      if (insideStringSpan(strings, match.index ?? 0)) continue;
      const name = match[1];
      const { expr } = captureExpr(code, (match.index ?? 0) + match[0].length, ";,");
      const value = evalStringExpr(expr, bindings);
      if (value !== null) {
        if (bindings.has(name) && bindings.get(name) !== value) poisoned.add(name);
        else bindings.set(name, value);
      } else {
        const trimmed = expr.trim();
        if (trimmed.startsWith("{")) {
          for (const prop of splitTopLevel(trimmed.slice(1, trimmed.lastIndexOf("}")), ",")) {
            const pair = /^\s*(?:([A-Za-z_$][\w$]*)|(['"])([^'"]*)\2)\s*:\s*([\s\S]+)$/.exec(prop);
            if (pair) {
              const propValue = evalStringExpr(pair[4], bindings);
              if (propValue !== null) bindings.set(`${name}.${pair[1] ?? pair[3]}`, propValue);
            }
          }
        }
      }
    }
    const assignRe = /(?:^|[;\n{}])\s*([A-Za-z_$][\w$]*)\s*=(?![=>])/g;
    for (const match of code.matchAll(assignRe)) {
      if (insideStringSpan(strings, match.index ?? 0)) continue;
      const name = match[1];
      if (!bindings.has(name)) continue;
      const { expr } = captureExpr(code, (match.index ?? 0) + match[0].length, ";,");
      if (evalStringExpr(expr, bindings) !== bindings.get(name)) poisoned.add(name);
    }
  }
  for (const name of poisoned) bindings.delete(name);
  return bindings;
}

// ---------------------------------------------------------------------------
// Import specifiers
// ---------------------------------------------------------------------------

export interface SpecifierRef {
  specifier: string;
  resolved: string;
  typeOnly: boolean;
  kind: "import" | "export" | "dynamic" | "require" | "mock";
}

function normalizePath(p: string): string {
  const parts: string[] = [];
  for (const segment of p.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") parts.pop();
    else parts.push(segment);
  }
  return parts.join("/");
}

export function resolveSpecifier(fromRelative: string, specifier: string): string {
  const clean = specifier.replace(/\\/g, "/").split(/[?#]/)[0];
  let resolved: string;
  if (clean.startsWith("@/")) resolved = `src/${clean.slice(2)}`;
  else if (clean.startsWith("./") || clean.startsWith("../")) {
    const dir = fromRelative.split("/").slice(0, -1).join("/");
    resolved = normalizePath(`${dir}/${clean}`);
  } else if (clean.startsWith("/")) resolved = normalizePath(clean.slice(1));
  else return clean;
  resolved = normalizePath(resolved);
  resolved = resolved.replace(/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, "");
  if (resolved.endsWith("/index")) resolved = resolved.slice(0, -"/index".length);
  return resolved;
}

function clauseIsTypeOnly(clause: string): boolean {
  const trimmed = clause.trim();
  if (/^type\b/.test(trimmed)) return true;
  const braces = /^\{([\s\S]*)\}$/.exec(trimmed);
  if (!braces) return false;
  const entries = braces[1].split(",").map((e) => e.trim()).filter(Boolean);
  return entries.length > 0 && entries.every((e) => /^type\s+/.test(e));
}

export function extractSpecifiers(
  relative: string,
  lexed: LexedSource,
  bindings: ReadonlyMap<string, string>,
): SpecifierRef[] {
  const { code } = lexed;
  const refs: SpecifierRef[] = [];
  const push = (expr: string, typeOnly: boolean, kind: SpecifierRef["kind"]) => {
    const cleaned = expr.replace(/\s+(?:assert|with)\s*\{[\s\S]*$/, "");
    const specifier = evalStringExpr(cleaned, bindings);
    if (specifier === null) return;
    refs.push({ specifier, resolved: resolveSpecifier(relative, specifier), typeOnly, kind });
  };

  const stmtRe = /\b(import|export)\b(?!\s*[.(])/g;
  for (const match of code.matchAll(stmtRe)) {
    if (insideStringSpan(lexed.strings, match.index ?? 0)) continue;
    const start = (match.index ?? 0) + match[0].length;
    const { expr: clause } = captureExpr(code, start, ";");
    const fromMatch = /\bfrom\b(?![\w$])/.exec(clause);
    if (fromMatch) {
      const before = clause.slice(0, fromMatch.index);
      if (/=/.test(before)) continue;
      push(clause.slice(fromMatch.index + 4), clauseIsTypeOnly(before), match[1] as "import" | "export");
    } else if (match[1] === "import") {
      const trimmed = clause.trim();
      if (/^['"`]/.test(trimmed) || /^[A-Za-z_$][\w$]*$/.test(trimmed)) {
        push(clause, false, "import");
      }
    }
  }
  const callRe = /\b(import|require)\s*\(|\b(?:vi|jest)\s*\.\s*mock\s*\(/g;
  for (const match of code.matchAll(callRe)) {
    if (insideStringSpan(lexed.strings, match.index ?? 0)) continue;
    const start = (match.index ?? 0) + match[0].length;
    const { expr } = captureExpr(code, start, ",)");
    // `type X = import("...").T` e import-type: nao carrega runtime.
    // So o contexto de alias/interface marca typeOnly; `await import()`,
    // `return import()` e atribuicao comum continuam runtime.
    const statementBefore = code
      .slice(0, match.index ?? 0)
      .split(/[;\n]/)
      .pop() ?? "";
    const typeOnly =
      match[1] === "import" &&
      (/^\s*(?:export\s+)?(?:declare\s+)?type\s+[A-Za-z_$][\w$]*\b[^=]*=/.test(
        statementBefore,
      ) ||
        /\binterface\s+[A-Za-z_$][\w$]*\b[^ {]*\s+extends\s*$/.test(
          statementBefore,
        ));
    push(expr, typeOnly, match[1] === "import" ? "dynamic" : match[1] === "require" ? "require" : "mock");
  }
  return refs;
}

// ---------------------------------------------------------------------------
// Member calls and chains (dot / bracket / optional-chain / generics)
// ---------------------------------------------------------------------------

export interface MemberCall {
  name: string;
  receiver: string;
  argsStart: number;
  argsEnd: number;
  end: number;
}

function matchingParen(code: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < code.length; i++) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      i++;
      while (i < code.length && code[i] !== ch && (ch === "`" || code[i] !== "\n")) {
        if (code[i] === "\\") i++;
        i++;
      }
    } else if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return code.length;
}

function skipGenerics(code: string, start: number): number {
  let i = start;
  while (i < code.length && /\s/.test(code[i])) i++;
  if (code[i] !== "<") return start;
  let depth = 0;
  for (; i < code.length; i++) {
    if (code[i] === "<") depth++;
    else if (code[i] === ">") {
      depth--;
      if (depth === 0) return i + 1;
    } else if (code[i] === ";" || code[i] === "\n") return start;
  }
  return start;
}

function parseMemberCallAt(
  code: string,
  start: number,
  bindings: ReadonlyMap<string, string>,
): MemberCall | null {
  const rest = code.slice(start);
  let name: string | null = null;
  let consumed = 0;
  const dot = /^(?:\?\.)?\s*\.\s*([A-Za-z_$][\w$]*)/.exec(rest) ?? /^\?\.\s*([A-Za-z_$][\w$]*)/.exec(rest);
  if (dot) {
    name = dot[1];
    consumed = dot[0].length;
  } else {
    const bracket = /^(?:\?\.)?\s*\[\s*/.exec(rest);
    if (!bracket) return null;
    const { expr, end } = captureExpr(code, start + bracket[0].length, "]");
    if (code[end] !== "]") return null;
    name = evalStringExpr(expr, bindings);
    if (name === null) return null;
    consumed = end - start + 1;
  }
  const i = skipGenerics(code, start + consumed);
  const optional = /^\s*(?:\?\.)?\s*\(/.exec(code.slice(i));
  if (!optional) return null;
  const openIndex = i + optional[0].length - 1;
  const argsEnd = matchingParen(code, openIndex);
  const before = code.slice(Math.max(0, start - 80), start);
  const receiver = /([A-Za-z_$][\w$]*)\s*$/.exec(before)?.[1] ?? "";
  return { name, receiver, argsStart: openIndex + 1, argsEnd, end: Math.min(argsEnd + 1, code.length) };
}

export function findMemberCalls(
  code: string,
  bindings: ReadonlyMap<string, string>,
  names?: ReadonlySet<string>,
  strings: readonly StringSpan[] = [],
): MemberCall[] {
  const calls: MemberCall[] = [];
  const accessRe = /(?:\?\.|\.|\[)/g;
  for (const match of code.matchAll(accessRe)) {
    if (insideStringSpan(strings, match.index ?? 0)) continue;
    const call = parseMemberCallAt(code, match.index ?? 0, bindings);
    if (call && (!names || names.has(call.name))) calls.push(call);
  }
  return calls;
}

function chainedMethods(
  code: string,
  start: number,
  bindings: ReadonlyMap<string, string>,
): { methods: string[]; end: number } {
  const methods: string[] = [];
  let i = start;
  for (;;) {
    const gap = /^\s*/.exec(code.slice(i))?.[0].length ?? 0;
    const call = parseMemberCallAt(code, i + gap, bindings);
    if (!call) break;
    methods.push(call.name);
    i = call.end;
  }
  return { methods, end: i };
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export function isRuntimeCodeFile(relative: string): boolean {
  return (
    CODE_FILE_RE.test(relative) &&
    !relative.split("/").includes("__tests__") &&
    !TEST_FILE_RE.test(relative)
  );
}

export function analyzeIntegrationAccess(relative: string, content: string): string[] {
  const lexed = lexSource(content);
  const bindings = collectLiteralBindings(lexed.code, lexed.strings);
  const violations: string[] = [];
  for (const ref of extractSpecifiers(relative, lexed, bindings)) {
    if (ref.typeOnly || ref.kind === "mock") continue;
    if (ref.specifier === SUPABASE_PACKAGE || ref.specifier.startsWith(`${SUPABASE_PACKAGE}/`)) {
      violations.push(
        `${relative}: direct runtime @supabase/supabase-js access is forbidden in src/modules/business. Move infrastructure ownership to core.`,
      );
    } else if (ref.resolved === INTEGRATIONS_ROOT || ref.resolved.startsWith(`${INTEGRATIONS_ROOT}/`)) {
      violations.push(
        `${relative}: direct runtime @/integrations/* access is forbidden in src/modules/business. Move infrastructure ownership to core.`,
      );
    }
  }
  return [...new Set(violations)];
}

export function mutatesBusinessData(content: string): boolean {
  const lexed = lexSource(content);
  const bindings = collectLiteralBindings(lexed.code, lexed.strings);
  const { code } = lexed;

  const isBusinessDataFrom = (text: string, call: MemberCall): boolean => {
    const arg = captureExpr(text, call.argsStart, ",)").expr;
    const table = evalStringExpr(arg, bindings);
    return table !== null && BUSINESS_DATA_TABLES.has(table);
  };

  const fromCalls = findMemberCalls(code, bindings, new Set(["from"]), lexed.strings).filter((call) =>
    isBusinessDataFrom(code, call),
  );
  for (const call of fromCalls) {
    const { methods } = chainedMethods(code, call.end, bindings);
    if (methods.some((m) => MUTATION_METHODS.has(m))) return true;
  }

  const queryVars = new Set<string>();
  const declRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=(?![=>])/g;
  const declarations: { name: string; expr: string }[] = [];
  for (const match of code.matchAll(declRe)) {
    const { expr } = captureExpr(code, (match.index ?? 0) + match[0].length, ";,");
    declarations.push({ name: match[1], expr });
  }
  for (let pass = 0; pass < 4; pass++) {
    for (const decl of declarations) {
      if (queryVars.has(decl.name)) continue;
      const innerFrom = findMemberCalls(decl.expr, bindings, new Set(["from"])).some((call) =>
        isBusinessDataFrom(decl.expr, call),
      );
      const aliasOfQuery = [...queryVars].some((v) =>
        new RegExp(`^\\s*(?:await\\s+)?\\(?\\s*${v}\\b`).test(decl.expr),
      );
      if (innerFrom || aliasOfQuery) queryVars.add(decl.name);
    }
  }
  if (queryVars.size > 0) {
    for (const call of findMemberCalls(code, bindings, MUTATION_METHODS, lexed.strings)) {
      if (queryVars.has(call.receiver)) return true;
    }
    const destructureRe = /\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*([A-Za-z_$][\w$]*)\b/g;
    for (const match of code.matchAll(destructureRe)) {
      if (!queryVars.has(match[2])) continue;
      const names = match[1].split(",").map((e) => e.split(":")[0].trim());
      if (names.some((n) => MUTATION_METHODS.has(n))) return true;
    }
  }
  return false;
}

export function analyzeRetiredAnalytics(relative: string, content: string): string[] {
  const lexed = lexSource(content);
  const bindings = collectLiteralBindings(lexed.code, lexed.strings);
  const seen = new Set<string>();
  for (const span of lexed.strings) if (span.value !== null) seen.add(span.value);
  for (const value of bindings.values()) seen.add(value);
  const concatRe =
    /(?:['"`][^'"`]*['"`]|[A-Za-z_$][\w$]*)(?:\s*\+\s*(?:['"`][^'"`]*['"`]|[A-Za-z_$][\w$]*))+/g;
  for (const match of lexed.code.matchAll(concatRe)) {
    const value = evalStringExpr(match[0], bindings);
    if (value !== null) seen.add(value);
  }
  return RETIRED_BUSINESS_ANALYTICS_MARKERS.filter((marker) => seen.has(marker)).map(
    (marker) =>
      `${relative}: retired Business views analytics dependency "${marker}" is forbidden; use AnalyticsService instead.`,
  );
}

function importedLocalNames(code: string, symbol: string): Set<string> {
  const names = new Set([symbol]);
  const re = new RegExp(`\\b${symbol}\\s+as\\s+([A-Za-z_$][\\w$]*)`, "g");
  for (const match of code.matchAll(re)) names.add(match[1]);
  const aliasRe = new RegExp(`\\b(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*${symbol}\\b`, "g");
  for (const match of code.matchAll(aliasRe)) names.add(match[1]);
  return names;
}

function callsDelegatedMethod(content: string, symbol: string, method: string): boolean {
  const lexed = lexSource(content);
  const bindings = collectLiteralBindings(lexed.code, lexed.strings);
  const receivers = importedLocalNames(lexed.blanked, symbol);
  for (const call of findMemberCalls(lexed.code, bindings, new Set([method]), lexed.strings)) {
    if (receivers.has(call.receiver)) return true;
  }
  const destructureRe = new RegExp(
    `\\b(?:const|let|var)\\s*\\{[^}]*\\b${method}\\b[^}]*\\}\\s*=\\s*(${[...receivers].join("|")})\\b`,
  );
  return destructureRe.test(lexed.blanked);
}

export function analyzeAnalyticsService(content: string): string[] {
  const violations: string[] = [];
  if (!callsDelegatedMethod(content, "AnalyticsService", "getMetrics")) {
    violations.push(
      `${BUSINESS_ANALYTICS_SERVICE}: business analytics reads must delegate to AnalyticsService.getMetrics().`,
    );
  }
  for (const violation of analyzeIntegrationAccess(BUSINESS_ANALYTICS_SERVICE, content)) {
    violations.push(
      violation.replace(
        /direct runtime .*$/,
        "direct integration access is retired; AnalyticsService owns analytics persistence and RPCs.",
      ),
    );
  }
  return [...new Set(violations)];
}

export function analyzeCreateHook(content: string): string[] {
  const violations: string[] = [];
  if (!callsDelegatedMethod(content, "BusinessService", "createBusiness")) {
    violations.push(
      `${BUSINESS_CREATE_HOOK}: business creation must delegate to BusinessService.createBusiness().`,
    );
  }
  const lexed = lexSource(content);
  const bindings = collectLiteralBindings(lexed.code, lexed.strings);
  const specifiers = extractSpecifiers(BUSINESS_CREATE_HOOK, lexed, bindings);
  if (
    /\bMultiProfileService\b/.test(lexed.blanked) ||
    specifiers.some((ref) => ref.resolved.split("/").includes("MultiProfileService"))
  ) {
    violations.push(
      `${BUSINESS_CREATE_HOOK}: parallel profile-first business creation via MultiProfileService is retired.`,
    );
  }
  if (findMemberCalls(lexed.code, bindings, new Set(["createProfile"]), lexed.strings).length > 0) {
    violations.push(
      `${BUSINESS_CREATE_HOOK}: module-level profile creation is forbidden; BusinessService owns the create orchestration.`,
    );
  }
  return violations;
}

// ---------------------------------------------------------------------------
// Tree walk (fail-closed: symlinks, unreadable entries and missing roots are
// violations, never silently skipped)
// ---------------------------------------------------------------------------

function walk(root: string, relativeDir: string, violations: string[]): string[] {
  const absoluteDir = path.join(root, relativeDir);
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(absoluteDir, { withFileTypes: true });
  } catch {
    violations.push(`${relativeDir}: scan root is missing or unreadable.`);
    return [];
  }
  const files: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = `${relativeDir}/${entry.name}`;
    if (entry.isSymbolicLink()) {
      violations.push(`${relative}: symlink inside scanned tree is forbidden (scan integrity).`);
    } else if (entry.isDirectory()) {
      if (["node_modules", ".git", "dist", "build"].includes(entry.name)) {
        violations.push(`${relative}: unexpected ${entry.name}/ inside scanned tree (scan integrity).`);
      } else {
        files.push(...walk(root, relative, violations));
      }
    } else if (entry.isFile() && isRuntimeCodeFile(relative)) {
      files.push(relative);
    }
  }
  return files;
}

export function collectViolations(root: string): string[] {
  const violations: string[] = [];
  for (const required of [BUSINESS_ROOT, BUSINESS_CORE_ROOT]) {
    if (!fs.existsSync(path.join(root, required))) {
      violations.push(`${required}: Business module root missing.`);
    }
  }
  if (violations.length > 0) return violations;

  for (const relative of walk(root, SOURCE_ROOT, violations)) {
    let content: string;
    try {
      content = fs.readFileSync(path.join(root, relative), "utf8");
    } catch {
      violations.push(`${relative}: unreadable during scan (scan integrity).`);
      continue;
    }
    if (relative.startsWith(`${BUSINESS_ROOT}/`)) {
      violations.push(...analyzeIntegrationAccess(relative, content));
    }
    if (!relative.startsWith(BUSINESS_OWNER_ROOT) && mutatesBusinessData(content)) {
      violations.push(
        `${relative}: runtime mutation of business_data is forbidden outside ${BUSINESS_OWNER_ROOT}. Delegate to the Business owner.`,
      );
    }
    if (relative.startsWith(`${BUSINESS_CORE_ROOT}/`)) {
      violations.push(...analyzeRetiredAnalytics(relative, content));
    }
  }

  const analyticsPath = path.join(root, BUSINESS_ANALYTICS_SERVICE);
  if (!fs.existsSync(analyticsPath)) {
    violations.push(`${BUSINESS_ANALYTICS_SERVICE}: Business analytics adapter is missing.`);
  } else {
    violations.push(...analyzeAnalyticsService(fs.readFileSync(analyticsPath, "utf8")));
  }

  const createHookPath = path.join(root, BUSINESS_CREATE_HOOK);
  if (!fs.existsSync(createHookPath)) {
    violations.push(`${BUSINESS_CREATE_HOOK}: compatibility create hook is missing.`);
  } else {
    violations.push(...analyzeCreateHook(fs.readFileSync(createHookPath, "utf8")));
  }

  for (const retiredBridge of RETIRED_PUBLIC_SNAPSHOT_BRIDGES) {
    try {
      fs.lstatSync(path.join(root, retiredBridge));
      violations.push(`${retiredBridge}: retired compatibility bridge was recreated.`);
    } catch {
      // Absent (including no dangling symlink): the retired state.
    }
  }

  return [...new Set(violations)];
}

function main(): void {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const violations = collectViolations(root);
  if (violations.length > 0) {
    console.error("Business module boundary violations:\n");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }
  console.log(
    "Business boundary valid: module infrastructure access is isolated, BusinessService remains the single create authority, business_data runtime writes remain owned by src/core/business, Business analytics delegates to AnalyticsService, legacy business_views runtime dependencies remain retired, and retired public snapshot bridges remain absent.",
  );
}

const invokedAsScript =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedAsScript) main();

export { TYPE_ONLY_IMPORT_RE };

/* Compatibilidade com a API da onda 321B (mesmas regras, primitivas 329B). */
export function findDirectInfrastructureAccess(
  relative: string,
  content: string,
): string[] {
  const kinds = new Set<string>();
  for (const violation of analyzeIntegrationAccess(relative, content)) {
    kinds.add(
      violation.includes("@supabase/supabase-js")
        ? "supabase-package"
        : "integrations",
    );
  }
  return [...kinds];
}

export function findRetiredAnalyticsMarkers(content: string): string[] {
  return analyzeRetiredAnalytics("", content).map(
    (violation) => violation.match(/dependency "([^"]+)"/)?.[1] ?? "",
  ).filter(Boolean);
}

export function hasCodeToken(content: string, token: string): boolean {
  return lexSource(content).blanked.includes(token);
}
