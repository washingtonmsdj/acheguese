#!/usr/bin/env tsx

/**
 * Session Context Ambiguous Identifier Validator
 *
 * Scans source files under src/ for ambiguous identifiers defined in
 * canonical-boundary.ts (ProhibitedIdentifier type) and for regression
 * symbols that were removed from the session layer.
 *
 * Fail-closed contract (onda 332B): the previous line-regex scanner only
 * saw the exact spelling in .ts/.tsx files. It missed code after a block
 * comment on the same line, string concatenation / template construction
 * of the field name (`row['author' + '_id']`), unicode-escaped
 * identifiers (`author\u005fid`), .mts/.js/.generated.ts files and any
 * file under a directory named `dist`; it also flagged mentions inside
 * inline comments, resolved `src/` from the cwd (scanning the wrong tree
 * or an empty one as "valid") and duplicated the prohibited list instead
 * of checking it against the canonical type — which itself listed the
 * qualified names as "prohibited", identical to QualifiedIdentifier.
 *
 * This scanner tokenizes (comments stripped, strings/templates/regex
 * consumed as tokens), decodes identifier escapes, evaluates literal
 * string construction (concatenation, template, const bindings), walks
 * every source extension without name-based directory skips, treats
 * symlinked directories / broken links / missing or empty src as
 * structural violations, resolves the repo root from this file (never
 * the cwd) and verifies the suggestion map against the canonical unions.
 *
 * Validates: Requirements 9.5, 9.6, 11.5–11.7
 */

import { lstatSync, readFileSync, readdirSync, readlinkSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface Violation {
  file: string;
  line: number;
  identifier: string;
  suggestion: string;
}

export interface RegressionViolation {
  file: string;
  line: number;
  symbol: string;
  message: string;
}

export interface ValidationResult {
  violations: Violation[];
  regressions: RegressionViolation[];
  structural: string[];
  filesScanned: number;
}

// Maps each prohibited identifier to its qualified replacement. The keys
// and values are verified against canonical-boundary.ts at runtime, so
// this map cannot silently drift from the SSOT unions.
export const AMBIGUOUS_IDENTIFIERS: Record<string, string> = {
  author_id: "author_profile_id",
  authorId: "authorProfileId",
  owner_id: "owner_profile_id",
  ownerId: "ownerProfileId",
  creator_id: "creator_profile_id",
  creatorId: "creatorProfileId",
  driver_id: "driver_profile_id",
  driverId: "driverProfileId",
  sender_id: "sender_profile_id",
  senderId: "senderProfileId",
  recipient_id: "recipient_profile_id",
  recipientId: "recipientProfileId",
  moderator_id: "moderator_profile_id",
  moderatorId: "moderatorProfileId",
  reviewer_id: "reviewer_profile_id",
  reviewerId: "reviewerProfileId",
};

export const REGRESSION_SYMBOLS: Record<string, string> = {
  useAuthContext:
    "❌ REGRESSION: useAuthContext was removed. Use useSessionContext from @/core/session instead.",
  AuthProvider:
    "❌ REGRESSION: AuthProvider was removed. SessionProvider is the only auth provider.",
  canUserPerformAction:
    "❌ REGRESSION: canUserPerformAction was removed. CapabilityPreviewService is UI-only; enforce protected commands in the backend.",
  useUserPermissions:
    "❌ REGRESSION: useUserPermissions was removed. Use CapabilityPreviewService only for UI visibility and enforce protected commands in the backend.",
  useActiveProfile:
    "❌ REGRESSION: useActiveProfile was removed. Use useSessionContext from @/core/session instead.",
  useUserProfiles:
    "❌ REGRESSION: useUserProfiles was removed. Use useSessionContext from @/core/session instead.",
};

const CANONICAL_BOUNDARY_REL = "src/core/session/types/canonical-boundary.ts";
const SOURCE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
]);

// ---------------------------------------------------------------------------
// Lexer
// ---------------------------------------------------------------------------

type TokenKind = "ident" | "string" | "template" | "punct";

interface Token {
  kind: TokenKind;
  /** Decoded identifier / literal string value; null for dynamic template. */
  value: string | null;
  line: number;
  /** Static parts of a dynamic template literal, in order. */
  parts?: string[];
}

function decodeEscapes(raw: string): string {
  return raw.replace(
    /\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|n|r|t|b|f|v|0|(.))/gs,
    (_m, braced, uni, hex, other) => {
      if (braced) return String.fromCodePoint(parseInt(braced, 16));
      if (uni) return String.fromCharCode(parseInt(uni, 16));
      if (hex) return String.fromCharCode(parseInt(hex, 16));
      if (other !== undefined) return other;
      return "";
    },
  );
}

const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;

function lex(source: string, baseLine = 1): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = baseLine;
  const n = source.length;

  const advance = (count: number) => {
    for (let k = 0; k < count && i < n; k++, i++) {
      if (source[i] === "\n") line++;
    }
  };

  while (i < n) {
    const ch = source[i];
    const tokenLine = line;

    if (ch === "\n" || ch === " " || ch === "\t" || ch === "\r") {
      advance(1);
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      while (i < n && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      advance(2);
      while (i < n && !(source[i] === "*" && source[i + 1] === "/")) {
        advance(1);
      }
      advance(2);
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let raw = "";
      advance(1);
      while (i < n && source[i] !== quote) {
        if (source[i] === "\\") {
          raw += source.slice(i, i + 2);
          advance(2);
        } else {
          raw += source[i];
          advance(1);
        }
      }
      advance(1);
      tokens.push({ kind: "string", value: decodeEscapes(raw), line: tokenLine });
      continue;
    }
    if (ch === "`") {
      advance(1);
      const parts: string[] = [];
      let current = "";
      let dynamic = false;
      let literalValue: string | null = "";
      const innerTokens: Token[] = [];
      while (i < n && source[i] !== "`") {
        if (source[i] === "\\") {
          current += source.slice(i, i + 2);
          advance(2);
        } else if (source[i] === "$" && source[i + 1] === "{") {
          parts.push(decodeEscapes(current));
          current = "";
          advance(2);
          const exprLine = line;
          let depth = 1;
          let expr = "";
          while (i < n && depth > 0) {
            const c = source[i];
            if (c === "{") depth++;
            if (c === "}") {
              depth--;
              if (depth === 0) break;
            }
            expr += c;
            advance(1);
          }
          advance(1);
          const inner = lex(expr, exprLine);
          innerTokens.push(...inner);
          const innerValue = evaluateLiteralTokens(inner);
          if (innerValue === null) {
            dynamic = true;
            literalValue = null;
          } else if (literalValue !== null) {
            literalValue += parts[parts.length - 1] + innerValue;
          }
        } else {
          current += source[i];
          advance(1);
        }
      }
      advance(1);
      parts.push(decodeEscapes(current));
      if (!dynamic && literalValue !== null) {
        literalValue += parts[parts.length - 1];
        tokens.push({ kind: "template", value: literalValue, line: tokenLine });
      } else {
        tokens.push({ kind: "template", value: null, line: tokenLine, parts });
      }
      tokens.push(...innerTokens);
      continue;
    }
    if (ch === "/") {
      const prev = tokens[tokens.length - 1];
      const regexAllowed =
        !prev ||
        (prev.kind === "punct" && ![")", "]", "}"].includes(prev.value ?? ""));
      if (regexAllowed) {
        advance(1);
        let inClass = false;
        while (i < n && source[i] !== "\n") {
          const c = source[i];
          if (c === "\\") {
            advance(2);
            continue;
          }
          if (c === "[") inClass = true;
          if (c === "]") inClass = false;
          advance(1);
          if (c === "/" && !inClass) break;
        }
        while (i < n && IDENT_PART.test(source[i])) advance(1);
        tokens.push({ kind: "punct", value: "regex", line: tokenLine });
        continue;
      }
      tokens.push({ kind: "punct", value: "/", line: tokenLine });
      advance(1);
      continue;
    }
    if (IDENT_START.test(ch) || (ch === "\\" && source[i + 1] === "u")) {
      let raw = "";
      while (i < n) {
        if (IDENT_PART.test(source[i])) {
          raw += source[i];
          advance(1);
        } else if (source[i] === "\\" && source[i + 1] === "u") {
          const braced = /^u\{[0-9a-fA-F]+\}/.exec(source.slice(i + 1));
          const plain = /^u[0-9a-fA-F]{4}/.exec(source.slice(i + 1));
          const esc = braced ?? plain;
          if (!esc) break;
          raw += "\\" + esc[0];
          advance(1 + esc[0].length);
        } else {
          break;
        }
      }
      tokens.push({ kind: "ident", value: decodeEscapes(raw), line: tokenLine });
      continue;
    }
    tokens.push({ kind: "punct", value: ch, line: tokenLine });
    advance(1);
  }
  return tokens;
}

/** Evaluate a token slice that is only literal strings joined by `+`. */
function evaluateLiteralTokens(tokens: Token[]): string | null {
  if (tokens.length === 0) return null;
  let value = "";
  let expectOperand = true;
  for (const token of tokens) {
    if (expectOperand) {
      if ((token.kind === "string" || token.kind === "template") && token.value !== null) {
        value += token.value;
        expectOperand = false;
      } else {
        return null;
      }
    } else if (token.kind === "punct" && token.value === "+") {
      expectOperand = true;
    } else {
      return null;
    }
  }
  return expectOperand ? null : value;
}

// ---------------------------------------------------------------------------
// Source scanning
// ---------------------------------------------------------------------------

function stringValueViolations(value: string): string[] {
  const found: string[] = [];
  for (const identifier of Object.keys(AMBIGUOUS_IDENTIFIERS)) {
    if (value === identifier) {
      found.push(identifier);
      continue;
    }
    // Field-list / projection strings: "id, author_id", "author_id:alias",
    // PostgREST filter head "author_id.eq.<uuid>". Prose (sentence
    // punctuation, accents) does not match the field charset.
    const tokenPattern = new RegExp(`(?<![A-Za-z0-9_$])${identifier}(?![A-Za-z0-9_$])`);
    if (
      tokenPattern.test(value) &&
      /^[\w\s,()*:.]+$/.test(value) &&
      (value.includes(",") || value.includes("(") || value.startsWith(`${identifier}.`))
    ) {
      found.push(identifier);
    }
  }
  return found;
}

/** Could static fragments around a dynamic hole complete `target`? */
function fragmentsCouldComplete(parts: string[], target: string): boolean {
  // Prefix-anchored only: a bare `${x}` or `${x}_id` template matches
  // every prohibited name and would flag generic code; construction
  // that starts with a meaningful static prefix (`author_${x}`) is the
  // evasive shape. Suffix-only dynamic construction remains a residual.
  if (parts.length < 2 || parts[0].length < 3) return false;
  const pattern = new RegExp(
    "^" +
      parts
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join(".+") +
      "$",
  );
  return pattern.test(target);
}

export function scanSource(
  source: string,
  relPath: string,
): { violations: Violation[]; regressions: RegressionViolation[] } {
  const tokens = lex(source);
  const violations: Violation[] = [];
  const regressions: RegressionViolation[] = [];
  const seen = new Set<string>();

  const addViolation = (identifier: string, line: number) => {
    const key = `a:${identifier}:${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    violations.push({
      file: relPath,
      line,
      identifier,
      suggestion: AMBIGUOUS_IDENTIFIERS[identifier],
    });
  };
  const addRegression = (symbol: string, line: number) => {
    const key = `r:${symbol}:${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    regressions.push({ file: relPath, line, symbol, message: REGRESSION_SYMBOLS[symbol] });
  };
  const checkLiteralValue = (value: string, line: number) => {
    for (const identifier of stringValueViolations(value)) addViolation(identifier, line);
    if (Object.hasOwn(REGRESSION_SYMBOLS, value)) addRegression(value, line);
  };
  const checkDynamicParts = (parts: string[], line: number) => {
    for (const part of parts) checkLiteralValue(part, line);
    for (const identifier of Object.keys(AMBIGUOUS_IDENTIFIERS)) {
      if (fragmentsCouldComplete(parts, identifier)) addViolation(identifier, line);
    }
    for (const symbol of Object.keys(REGRESSION_SYMBOLS)) {
      if (fragmentsCouldComplete(parts, symbol)) addRegression(symbol, line);
    }
  };

  // Simple const/let/var string bindings, so `const P = 'author_'; row[P + 'id']`
  // is evaluated instead of trusted.
  const bindings = new Map<string, string>();
  for (let idx = 0; idx < tokens.length; idx++) {
    const token = tokens[idx];
    if (
      token.kind === "ident" &&
      (token.value === "const" || token.value === "let" || token.value === "var")
    ) {
      const name = tokens[idx + 1];
      const eq = tokens[idx + 2];
      if (name?.kind === "ident" && eq?.kind === "punct" && eq.value === "=") {
        const slice: Token[] = [];
        for (let j = idx + 3; j < tokens.length; j++) {
          const t = tokens[j];
          if (t.kind === "punct" && (t.value === ";" || t.value === ",")) break;
          slice.push(t);
        }
        const value = evaluateLiteralTokens(slice);
        if (value !== null && name.value) bindings.set(name.value, value);
      }
    }
  }

  const isOperand = (t: Token | undefined): boolean =>
    !!t &&
    (t.kind === "string" ||
      t.kind === "template" ||
      (t.kind === "ident" && t.value !== null && bindings.has(t.value)));

  for (let idx = 0; idx < tokens.length; idx++) {
    const token = tokens[idx];
    if (token.kind === "ident" && token.value) {
      if (Object.hasOwn(AMBIGUOUS_IDENTIFIERS, token.value)) addViolation(token.value, token.line);
      if (Object.hasOwn(REGRESSION_SYMBOLS, token.value)) addRegression(token.value, token.line);
    }
    if ((token.kind === "string" || token.kind === "template") && token.value !== null) {
      checkLiteralValue(token.value, token.line);
    }
    if (token.kind === "template" && token.value === null && token.parts) {
      checkDynamicParts(token.parts, token.line);
    }

    // Concatenation chains: operand (+ operand)+ where operands are
    // literals, bound identifiers or dynamic templates.
    if (
      isOperand(token) &&
      tokens[idx + 1]?.kind === "punct" &&
      tokens[idx + 1]?.value === "+" &&
      isOperand(tokens[idx + 2])
    ) {
      const parts: string[] = [];
      let dynamic = false;
      let j = idx;
      while (j < tokens.length) {
        const operand = tokens[j];
        if (operand.kind === "ident" && operand.value && bindings.has(operand.value)) {
          parts.push(bindings.get(operand.value) as string);
        } else if (operand.value !== null) {
          parts.push(operand.value);
        } else {
          dynamic = true;
          const frags = operand.parts ?? [""];
          for (const frag of frags) parts.push(frag);
        }
        if (
          tokens[j + 1]?.kind === "punct" &&
          tokens[j + 1]?.value === "+" &&
          isOperand(tokens[j + 2])
        ) {
          j += 2;
          continue;
        }
        break;
      }
      if (dynamic) {
        checkDynamicParts(parts, token.line);
      } else {
        checkLiteralValue(parts.join(""), token.line);
      }
      idx = j;
    }
  }

  return { violations, regressions };
}

// ---------------------------------------------------------------------------
// Tree walking + canonical SSOT check
// ---------------------------------------------------------------------------

export function collectSourceFiles(srcDir: string): {
  files: string[];
  structural: string[];
} {
  const files: string[] = [];
  const structural: string[] = [];

  const walk = (dir: string) => {
    let entries: string[];
    try {
      entries = readdirSync(dir).sort();
    } catch (error) {
      structural.push(`unreadable directory ${dir}: ${(error as Error).message}`);
      return;
    }
    for (const entry of entries) {
      if (entry === ".git") continue;
      const fullPath = join(dir, entry);
      let stat;
      try {
        stat = lstatSync(fullPath);
      } catch (error) {
        structural.push(`unstatable path ${fullPath}: ${(error as Error).message}`);
        continue;
      }
      if (stat.isSymbolicLink()) {
        let target;
        try {
          target = statSync(fullPath);
        } catch {
          structural.push(`broken symlink in src: ${fullPath} -> ${readlinkSync(fullPath)}`);
          continue;
        }
        if (target.isDirectory()) {
          structural.push(
            `symlinked directory in src (scan would escape the tree): ${fullPath}`,
          );
          continue;
        }
        if (SOURCE_EXTENSIONS.has(extname(entry).toLowerCase())) files.push(fullPath);
        continue;
      }
      if (stat.isDirectory()) {
        walk(fullPath);
      } else if (stat.isFile()) {
        if (SOURCE_EXTENSIONS.has(extname(entry).toLowerCase())) files.push(fullPath);
      } else {
        structural.push(`non-regular file in src: ${fullPath}`);
      }
    }
  };

  walk(srcDir);
  return { files, structural };
}

export function parseCanonicalBoundary(source: string): {
  prohibited: string[];
  qualified: string[];
} {
  const extract = (typeName: string): string[] => {
    const match = new RegExp(`export\\s+type\\s+${typeName}\\s*=([^;]+);`).exec(source);
    if (!match) return [];
    return [...match[1].matchAll(/"([^"]+)"|'([^']+)'/g)].map((m) => m[1] ?? m[2]);
  };
  return {
    prohibited: extract("ProhibitedIdentifier"),
    qualified: extract("QualifiedIdentifier"),
  };
}

function setDiff(a: string[], b: string[]): string[] {
  const bSet = new Set(b);
  return a.filter((value) => !bSet.has(value));
}

export function validateTree(rootDir: string): ValidationResult {
  const structural: string[] = [];
  const violations: Violation[] = [];
  const regressions: RegressionViolation[] = [];

  // SSOT: the suggestion map must match the canonical unions exactly.
  const canonicalPath = join(rootDir, CANONICAL_BOUNDARY_REL);
  let canonicalSource: string | null = null;
  try {
    canonicalSource = readFileSync(canonicalPath, "utf-8");
  } catch {
    structural.push(`canonical boundary missing or unreadable: ${CANONICAL_BOUNDARY_REL}`);
  }
  if (canonicalSource !== null) {
    const { prohibited, qualified } = parseCanonicalBoundary(canonicalSource);
    if (prohibited.length === 0 || qualified.length === 0) {
      structural.push(
        `canonical boundary unions unparseable or empty (prohibited=${prohibited.length}, qualified=${qualified.length})`,
      );
    } else {
      const mapKeys = Object.keys(AMBIGUOUS_IDENTIFIERS);
      const mapValues = Object.values(AMBIGUOUS_IDENTIFIERS);
      for (const missing of setDiff(prohibited, mapKeys)) {
        structural.push(
          `ProhibitedIdentifier "${missing}" has no qualified suggestion in validator`,
        );
      }
      for (const extra of setDiff(mapKeys, prohibited)) {
        structural.push(`validator prohibits "${extra}" but canonical boundary does not`);
      }
      for (const missing of setDiff(qualified, mapValues)) {
        structural.push(
          `QualifiedIdentifier "${missing}" is not a suggestion target in validator`,
        );
      }
      for (const extra of setDiff(mapValues, qualified)) {
        structural.push(
          `validator suggests "${extra}" but canonical boundary does not qualify it`,
        );
      }
      if (
        new Set(prohibited).size !== prohibited.length ||
        new Set(qualified).size !== qualified.length
      ) {
        structural.push("canonical boundary unions contain duplicates");
      }
    }
  }

  const srcDir = join(rootDir, "src");
  const { files, structural: walkStructural } = collectSourceFiles(srcDir);
  structural.push(...walkStructural);
  if (files.length === 0) {
    structural.push("src/ missing or contains no scannable source files (empty is not valid)");
  }

  for (const file of files) {
    const relPath = relative(rootDir, file).replace(/\\/g, "/");
    let content: string;
    try {
      content = readFileSync(file, "utf-8");
    } catch (error) {
      structural.push(`unreadable source file ${relPath}: ${(error as Error).message}`);
      continue;
    }
    const scanned = scanSource(content, relPath);
    // The canonical boundary is the definition site of the prohibited
    // names; every other file is judged, including generated files.
    if (relPath !== CANONICAL_BOUNDARY_REL) violations.push(...scanned.violations);
    regressions.push(...scanned.regressions);
  }

  return { violations, regressions, structural, filesScanned: files.length };
}

export function run(rootDir?: string): void {
  const root = rootDir ?? resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const { violations, regressions, structural, filesScanned } = validateTree(root);
  let hasErrors = false;

  if (structural.length > 0) {
    hasErrors = true;
    console.error("\n🚨 STRUCTURAL VIOLATIONS:");
    for (const message of structural) console.error(`  ${message}`);
  }
  if (regressions.length > 0) {
    hasErrors = true;
    console.error("\n🚨 REGRESSION GUARD VIOLATIONS:");
    for (const v of regressions) console.error(`  ${v.file}:${v.line} — ${v.message}`);
    console.error(
      `\n❌ ${regressions.length} regression(s) detected. These symbols were removed and must not return.`,
    );
  }
  if (violations.length > 0) {
    hasErrors = true;
    console.error("\n⚠️  AMBIGUOUS IDENTIFIER VIOLATIONS:");
    for (const v of violations) {
      console.error(
        `  ${v.file}:${v.line} - ambiguous identifier "${v.identifier}" found. Use "${v.suggestion}" instead.`,
      );
    }
    console.error(`\n❌ ${violations.length} ambiguous identifier violation(s) found.`);
  }

  if (!hasErrors) {
    console.log(
      `✅ No ambiguous session-context identifiers found (${filesScanned} files scanned).`,
    );
    console.log("✅ No regression guard violations found.");
    process.exit(0);
  }
  process.exit(1);
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  run();
}
