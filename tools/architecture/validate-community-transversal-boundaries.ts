#!/usr/bin/env tsx

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

/**
 * Fronteiras dos modulos transversais de comunidade (fail-closed).
 *
 * O julgamento e pelo ALVO RESOLVIDO do specifier, nao pela grafia: alias
 * `@/`, caminho relativo, side-effect, re-export, dynamic import, require(),
 * template literal, concatenacao, variavel/objeto literal, comentario entre
 * `from` e o specifier, backslash, query/hash, extensao e `/index` resolvem
 * para o mesmo caminho de repo e recebem o mesmo veredito. Specifier
 * dinamico nao resolvivel cujo prefixo estatico aponta para zona proibida
 * tambem e violacao. Acesso direto ao Supabase cobre dot/bracket/optional
 * chain, alias (`const db = supabase`), destructuring
 * (`const { from } = supabase`), import do client canonico e do pacote
 * `@supabase/supabase-js`.
 */

const TRANSVERSAL_MODULES = [
  "community-feed",
  "community-issues",
  "community-groups",
  "community-events",
  "community-recommendations",
  "community-lost-found",
] as const;

const CORE_DOMAIN_PATHS = [
  "src/core/community-feed",
  "src/core/community/alerts",
  "src/core/community-issues",
  "src/core/community-groups",
  "src/core/community-recommendations",
  "src/core/community-lost-found",
  "src/core/nearby",
] as const;

/** Unico contrato cross-domain permitido dentro de src/core/community. */
const CANONICAL_COMMUNITY_LAUNCH = "src/core/community/config/communityLaunch";

const CODE_FILE_RE = /\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/;
const DB_METHODS = new Set([
  "from",
  "rpc",
  "channel",
  "functions",
  "auth",
  "storage",
  "removeChannel",
]);

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

/* ------------------------------------------------------------------ */
/* Lexer: comentarios fora; strings/templates viram tokens com valor.  */
/* ------------------------------------------------------------------ */

type TemplatePart = string | { expr: Token[] };

interface Token {
  type: "ident" | "string" | "template" | "punct" | "number";
  value: string;
  parts?: TemplatePart[];
}

function unescapeString(raw: string): string {
  return raw.replace(/\\(x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|.)/g, (_m, esc: string) => {
    if (esc.startsWith("x")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    if (esc.startsWith("u{")) return String.fromCodePoint(parseInt(esc.slice(2, -1), 16));
    if (esc.startsWith("u")) return String.fromCharCode(parseInt(esc.slice(1), 16));
    switch (esc) {
      case "n": return "\n";
      case "t": return "\t";
      case "r": return "\r";
      default: return esc;
    }
  });
}

const IDENT_START = /[A-Za-z_$]/;
const IDENT_PART = /[A-Za-z0-9_$]/;

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = source.length;

  const prevSignificant = (): Token | undefined => tokens[tokens.length - 1];
  const regexAllowed = (): boolean => {
    const prev = prevSignificant();
    if (!prev) return true;
    if (prev.type === "string" || prev.type === "template" || prev.type === "number") return false;
    if (prev.type === "ident") {
      return ["return", "typeof", "case", "in", "of", "new", "delete", "void", "instanceof", "yield", "await", "else", "do"].includes(prev.value);
    }
    return prev.value !== ")" && prev.value !== "]" && prev.value !== "}";
  };

  function readTemplate(): Token {
    // source[i] === '`'
    i++;
    const parts: TemplatePart[] = [];
    let current = "";
    while (i < n) {
      const ch = source[i];
      if (ch === "\\") {
        current += unescapeString(source.slice(i, i + 2));
        i += 2;
        continue;
      }
      if (ch === "`") {
        i++;
        parts.push(current);
        return { type: "template", value: "", parts };
      }
      if (ch === "$" && source[i + 1] === "{") {
        parts.push(current);
        current = "";
        i += 2;
        const exprStart = i;
        let depth = 1;
        while (i < n && depth > 0) {
          const c = source[i];
          if (c === "{") depth++;
          else if (c === "}") {
            depth--;
            if (depth === 0) break;
          } else if (c === "'" || c === '"' || c === "`") {
            // pula string/template aninhado sem perder o fechamento
            const quote = c;
            i++;
            while (i < n && source[i] !== quote) {
              if (source[i] === "\\") i++;
              else if (quote === "`" && source[i] === "$" && source[i + 1] === "{") {
                // interpolacao aninhada: conta chaves a partir daqui
                depth++;
                i += 2;
                continue;
              }
              i++;
            }
          }
          i++;
        }
        parts.push({ expr: tokenize(source.slice(exprStart, i)) });
        i++; // fecha }
        continue;
      }
      current += ch;
      i++;
    }
    parts.push(current);
    return { type: "template", value: "", parts };
  }

  while (i < n) {
    const ch = source[i];

    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f" || ch === "\v") {
      i++;
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      while (i < n && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i++;
      let raw = "";
      while (i < n && source[i] !== quote && source[i] !== "\n") {
        if (source[i] === "\\") {
          raw += source.slice(i, i + 2);
          i += 2;
          continue;
        }
        raw += source[i];
        i++;
      }
      if (source[i] === quote) i++;
      tokens.push({ type: "string", value: unescapeString(raw) });
      continue;
    }
    if (ch === "`") {
      tokens.push(readTemplate());
      continue;
    }
    if (ch === "/" && regexAllowed()) {
      // regex literal: consome ate o fechamento fora de classe de caracteres
      i++;
      let inClass = false;
      while (i < n && source[i] !== "\n") {
        const c = source[i];
        if (c === "\\") { i += 2; continue; }
        if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) { i++; break; }
        i++;
      }
      while (i < n && IDENT_PART.test(source[i])) i++; // flags
      tokens.push({ type: "string", value: "" });
      continue;
    }
    if (IDENT_START.test(ch)) {
      let j = i + 1;
      while (j < n && IDENT_PART.test(source[j])) j++;
      tokens.push({ type: "ident", value: source.slice(i, j) });
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[0-9A-Za-z_.]/.test(source[j])) j++;
      tokens.push({ type: "number", value: source.slice(i, j) });
      i = j;
      continue;
    }
    const three = source.slice(i, i + 3);
    const two = source.slice(i, i + 2);
    if (["...", "===", "!==", "**=", "<<=", ">>=", "&&=", "||=", "??="].includes(three)) {
      tokens.push({ type: "punct", value: three });
      i += 3;
      continue;
    }
    if (["?.", "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "++", "--", "+=", "-=", "*=", "/=", "%=", "**", "<<", ">>"].includes(two)) {
      tokens.push({ type: "punct", value: two });
      i += 2;
      continue;
    }
    tokens.push({ type: "punct", value: ch });
    i++;
  }

  return tokens;
}

/* ------------------------------------------------------------------ */
/* Resolucao de expressao literal (string/template/concat/variavel).   */
/* ------------------------------------------------------------------ */

interface ResolvedExpr {
  /** valor completo quando resolvivel */
  value: string | null;
  /** prefixo estatico conhecido quando nao resolvivel por inteiro */
  prefix: string;
}

interface LiteralScope {
  strings: Map<string, string>;
  objects: Map<string, Map<string, string>>;
}

function resolveExpr(tokens: Token[], scope: LiteralScope): ResolvedExpr {
  const fail = (prefix = ""): ResolvedExpr => ({ value: null, prefix });
  if (tokens.length === 0) return fail();

  // remove parenteses externos e sufixos `as const` / `as string` / `!`
  let toks = tokens;
  for (;;) {
    if (toks.length >= 2 && toks[0].value === "(" && toks[toks.length - 1].value === ")") {
      let depth = 0;
      let wraps = true;
      for (let k = 0; k < toks.length; k++) {
        if (toks[k].value === "(") depth++;
        else if (toks[k].value === ")") {
          depth--;
          if (depth === 0 && k < toks.length - 1) { wraps = false; break; }
        }
      }
      if (wraps) { toks = toks.slice(1, -1); continue; }
    }
    const last = toks[toks.length - 1];
    const prev = toks[toks.length - 2];
    if (last?.value === "!" && toks.length > 1) { toks = toks.slice(0, -1); continue; }
    if (prev?.value === "as" && last?.type === "ident") { toks = toks.slice(0, -2); continue; }
    break;
  }
  if (toks.length === 0) return fail();

  // concatenacao no nivel superior
  let depth = 0;
  for (let k = 0; k < toks.length; k++) {
    const v = toks[k].value;
    if (v === "(" || v === "[" || v === "{") depth++;
    else if (v === ")" || v === "]" || v === "}") depth--;
    else if (v === "+" && depth === 0) {
      const left = resolveExpr(toks.slice(0, k), scope);
      const right = resolveExpr(toks.slice(k + 1), scope);
      if (left.value !== null && right.value !== null) {
        return { value: left.value + right.value, prefix: left.value + right.value };
      }
      if (left.value !== null) return fail(left.value + right.prefix);
      return fail(left.prefix);
    }
  }

  if (toks.length === 1) {
    const tok = toks[0];
    if (tok.type === "string") return { value: tok.value, prefix: tok.value };
    if (tok.type === "template") {
      let out = "";
      for (const part of tok.parts ?? []) {
        if (typeof part === "string") { out += part; continue; }
        const inner = resolveExpr(part.expr, scope);
        if (inner.value === null) return fail(out + inner.prefix);
        out += inner.value;
      }
      return { value: out, prefix: out };
    }
    if (tok.type === "ident") {
      const known = scope.strings.get(tok.value);
      if (known !== undefined) return { value: known, prefix: known };
      return fail();
    }
    return fail();
  }

  // membro de objeto literal: paths.business / paths["business"]
  if (toks[0].type === "ident" && scope.objects.has(toks[0].value)) {
    const obj = scope.objects.get(toks[0].value)!;
    if (toks.length === 3 && toks[1].value === "." && toks[2].type === "ident") {
      const known = obj.get(toks[2].value);
      if (known !== undefined) return { value: known, prefix: known };
    }
    if (toks.length === 4 && toks[1].value === "[" && toks[2].type === "string" && toks[3].value === "]") {
      const known = obj.get(toks[2].value);
      if (known !== undefined) return { value: known, prefix: known };
    }
  }

  return fail();
}

/** Coleta `const x = <literal>` e `const x = { k: <literal> }` do arquivo. */
function collectLiteralScope(tokens: Token[]): LiteralScope {
  const scope: LiteralScope = { strings: new Map(), objects: new Map() };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== "ident" || !["const", "let", "var"].includes(tok.value)) continue;
    let j = i + 1;
    // declaradores separados por virgula no nivel superior
    while (j < tokens.length) {
      const nameTok = tokens[j];
      if (nameTok?.type !== "ident") break;
      if (tokens[j + 1]?.value !== "=") break;
      // expressao ate `;` ou `,` de nivel superior
      let depth = 0;
      let end = j + 2;
      while (end < tokens.length) {
        const v = tokens[end].value;
        if (v === "(" || v === "[" || v === "{") depth++;
        else if (v === ")" || v === "]" || v === "}") {
          if (depth === 0) break;
          depth--;
        } else if (depth === 0 && (v === ";" || v === ",")) break;
        end++;
      }
      const expr = tokens.slice(j + 2, end);
      if (expr[0]?.value === "{" && expr[expr.length - 1]?.value === "}") {
        const obj = new Map<string, string>();
        let k = 1;
        while (k < expr.length - 1) {
          const keyTok = expr[k];
          if ((keyTok.type === "ident" || keyTok.type === "string") && expr[k + 1]?.value === ":") {
            let d = 0;
            let e = k + 2;
            while (e < expr.length - 1) {
              const v = expr[e].value;
              if (v === "(" || v === "[" || v === "{") d++;
              else if (v === ")" || v === "]" || v === "}") d--;
              else if (d === 0 && v === ",") break;
              e++;
            }
            const resolved = resolveExpr(expr.slice(k + 2, e), scope);
            if (resolved.value !== null) obj.set(keyTok.value, resolved.value);
            k = e + 1;
            continue;
          }
          k++;
        }
        if (obj.size > 0) scope.objects.set(nameTok.value, obj);
      } else {
        const resolved = resolveExpr(expr, scope);
        if (resolved.value !== null) scope.strings.set(nameTok.value, resolved.value);
      }
      if (tokens[end]?.value === ",") { j = end + 1; continue; }
      break;
    }
  }

  return scope;
}

/* ------------------------------------------------------------------ */
/* Extracao de specifiers (import/export-from/require/mock).           */
/* ------------------------------------------------------------------ */

export interface SpecifierRef {
  /** specifier resolvido, ou null quando dinamico nao resolvivel */
  specifier: string | null;
  /** prefixo estatico conhecido do specifier dinamico */
  prefix: string;
  kind: "static" | "dynamic" | "require" | "mock";
}

function exprUntilCloseParen(tokens: Token[], openIdx: number): Token[] {
  let depth = 0;
  const out: Token[] = [];
  for (let i = openIdx; i < tokens.length; i++) {
    const v = tokens[i].value;
    if (v === "(" || v === "[" || v === "{") {
      depth++;
      if (depth > 1) out.push(tokens[i]);
      continue;
    }
    if (v === ")" || v === "]" || v === "}") {
      depth--;
      if (depth === 0) break;
      out.push(tokens[i]);
      continue;
    }
    if (v === "," && depth === 1) break;
    out.push(tokens[i]);
  }
  return out;
}

function extractSpecifiers(tokens: Token[], scope: LiteralScope): SpecifierRef[] {
  const refs: SpecifierRef[] = [];
  const pushExpr = (expr: Token[], kind: SpecifierRef["kind"]) => {
    if (expr.length === 0) return;
    const resolved = resolveExpr(expr, scope);
    refs.push({ specifier: resolved.value, prefix: resolved.prefix, kind });
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== "ident") continue;
    const prev = tokens[i - 1];

    if (tok.value === "import" && prev?.value !== ".") {
      const next = tokens[i + 1];
      if (!next || next.value === ".") continue; // import.meta
      if (next.value === "(") {
        pushExpr(exprUntilCloseParen(tokens, i + 1), "dynamic");
        continue;
      }
      if (next.type === "string" || next.type === "template") {
        pushExpr([next], "static"); // side-effect
        continue;
      }
      // import ... from "..." (comentarios ja removidos pelo lexer)
      let depth = 0;
      for (let j = i + 1; j < tokens.length; j++) {
        const t = tokens[j];
        if (t.value === "{" || t.value === "(" || t.value === "[") depth++;
        else if (t.value === "}" || t.value === ")" || t.value === "]") depth--;
        else if (depth === 0 && t.value === ";") break;
        else if (depth === 0 && t.type === "ident" && t.value === "from") {
          const spec = tokens[j + 1];
          if (spec && (spec.type === "string" || spec.type === "template")) {
            pushExpr([spec], "static");
          }
          break;
        }
      }
      continue;
    }

    if (tok.value === "export" && prev?.value !== ".") {
      let depth = 0;
      for (let j = i + 1; j < tokens.length; j++) {
        const t = tokens[j];
        if (t.value === "{" || t.value === "(" || t.value === "[") depth++;
        else if (t.value === "}" || t.value === ")" || t.value === "]") {
          if (depth === 0) break;
          depth--;
        } else if (depth === 0 && t.value === ";") break;
        else if (depth === 0 && t.type === "ident" && t.value === "from") {
          const spec = tokens[j + 1];
          if (spec && (spec.type === "string" || spec.type === "template")) {
            pushExpr([spec], "static");
          }
          break;
        } else if (depth === 0 && t.type === "ident" && ["const", "let", "var", "function", "class", "default", "interface", "enum", "abstract", "async", "declare"].includes(t.value) && j === i + 1) {
          break; // declaracao, nao re-export
        } else if (depth === 0 && t.type === "ident" && t.value === "type" && j === i + 1 && tokens[j + 1]?.value !== "{" && tokens[j + 1]?.value !== "*") {
          break; // export type X = ..., nao re-export
        }
      }
      continue;
    }

    if (tok.value === "require" && tokens[i + 1]?.value === "(") {
      pushExpr(exprUntilCloseParen(tokens, i + 1), "require");
      continue;
    }

    if (
      (tok.value === "mock" || tok.value === "doMock" || tok.value === "unmock") &&
      prev?.value === "." &&
      (tokens[i - 2]?.value === "vi" || tokens[i - 2]?.value === "jest") &&
      tokens[i + 1]?.value === "("
    ) {
      pushExpr(exprUntilCloseParen(tokens, i + 1), "mock");
    }
  }

  return refs;
}

/* ------------------------------------------------------------------ */
/* Resolucao do specifier para caminho de repo.                        */
/* ------------------------------------------------------------------ */

/**
 * Resolve o specifier para um caminho posix relativo a raiz do repo
 * (ex.: "src/modules/business/pages/X"), sem extensao, sem "/index",
 * sem query/hash. Retorna null para pacote externo.
 */
export function resolveSpecifierTarget(specifier: string, fromRelativeFile: string): string | null {
  let spec = specifier.trim().replace(/\\/g, "/");
  try {
    spec = decodeURIComponent(spec);
  } catch {
    /* mantem grafia crua */
  }
  spec = spec.split(/[?#]/)[0];

  let target: string;
  if (spec.startsWith("@/")) {
    target = `src/${spec.slice(2)}`;
  } else if (spec.startsWith("./") || spec.startsWith("../") || spec === "." || spec === "..") {
    const fromDir = normalize(path.posix.dirname(fromRelativeFile));
    target = path.posix.normalize(path.posix.join(fromDir, spec));
  } else if (spec.startsWith("/src/")) {
    target = spec.slice(1);
  } else if (spec.startsWith("src/")) {
    target = spec;
  } else {
    return null; // pacote externo / builtin
  }

  target = path.posix.normalize(target).replace(/\/+$/, "");
  target = target.replace(/\.(ts|tsx|js|jsx|mts|cts|mjs|cjs)$/, "");
  if (target.endsWith("/index")) target = target.slice(0, -"/index".length);
  return target;
}

function isUnder(target: string, dir: string): boolean {
  return target === dir || target.startsWith(`${dir}/`);
}

/* ------------------------------------------------------------------ */
/* Acesso direto ao Supabase (dot/bracket/optional/alias/destruct).    */
/* ------------------------------------------------------------------ */

function hasDirectDbAccess(tokens: Token[]): boolean {
  const aliases = new Set<string>(["supabase"]);
  const destructuredFns = new Set<string>();

  // bindings de import chamados supabase (qualquer origem) viram alias
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === "ident" && tokens[i].value === "import" && tokens[i - 1]?.value !== ".") {
      let depth = 0;
      for (let j = i + 1; j < tokens.length; j++) {
        const t = tokens[j];
        if (t.value === "{") depth++;
        else if (t.value === "}") depth--;
        else if (depth === 0 && (t.value === ";" || (t.type === "ident" && t.value === "from"))) break;
        else if (t.type === "ident" && t.value === "supabase") {
          if (tokens[j + 1]?.value === "as" && tokens[j + 2]?.type === "ident") {
            aliases.add(tokens[j + 2].value);
          } else {
            aliases.add("supabase");
          }
        }
      }
    }
  }

  // alias por atribuicao e destructuring, iterando ate estabilizar
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type !== "ident" || !["const", "let", "var"].includes(tok.value)) continue;

      // const db = supabase / const db = (supabase as X)
      if (
        tokens[i + 1]?.type === "ident" &&
        tokens[i + 2]?.value === "=" &&
        !aliases.has(tokens[i + 1].value)
      ) {
        let j = i + 3;
        while (tokens[j]?.value === "(") j++;
        if (tokens[j]?.type === "ident" && aliases.has(tokens[j].value)) {
          aliases.add(tokens[i + 1].value);
          changed = true;
        }
        continue;
      }

      // const { from, rpc: r, supabase: db } = <alias ou qualquer objeto>
      if (tokens[i + 1]?.value === "{") {
        let depth = 0;
        let close = -1;
        for (let j = i + 1; j < tokens.length; j++) {
          if (tokens[j].value === "{") depth++;
          else if (tokens[j].value === "}") {
            depth--;
            if (depth === 0) { close = j; break; }
          }
        }
        if (close === -1 || tokens[close + 1]?.value !== "=") continue;
        let src = close + 2;
        while (tokens[src]?.value === "(") src++;
        const fromAlias = tokens[src]?.type === "ident" && aliases.has(tokens[src].value);
        for (let j = i + 2; j < close; j++) {
          const key = tokens[j];
          if (key.type !== "ident" && key.type !== "string") continue;
          let local = key.value;
          if (tokens[j + 1]?.value === ":" && tokens[j + 2]?.type === "ident") {
            local = tokens[j + 2].value;
            j += 2;
          }
          if (key.value === "supabase" && !aliases.has(local)) {
            aliases.add(local);
            changed = true;
          } else if (fromAlias && DB_METHODS.has(key.value) && !destructuredFns.has(local)) {
            destructuredFns.add(local);
            changed = true;
          }
        }
      }
    }
  }

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== "ident") continue;

    if (destructuredFns.has(tok.value) && tokens[i + 1]?.value === "(" && tokens[i - 1]?.value !== ".") {
      return true;
    }
    if (!aliases.has(tok.value)) continue;
    if (tokens[i - 1]?.value === "." || tokens[i - 1]?.value === "?.") continue; // propriedade alheia

    const next = tokens[i + 1];
    if ((next?.value === "." || next?.value === "?.") && tokens[i + 2]?.type === "ident" && DB_METHODS.has(tokens[i + 2].value)) {
      return true;
    }
    if (
      (next?.value === "[" || (next?.value === "?." && tokens[i + 2]?.value === "[")) &&
      (tokens[i + 2]?.type === "string" || tokens[i + 3]?.type === "string")
    ) {
      const key = next.value === "[" ? tokens[i + 2].value : tokens[i + 3].value;
      if (DB_METHODS.has(key)) return true;
    }
  }

  return false;
}

/* ------------------------------------------------------------------ */
/* Walk fail-closed (symlink de diretorio/quebrado = violacao).        */
/* ------------------------------------------------------------------ */

function walk(root: string, dir: string, violations: string[]): string[] {
  const files: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    violations.push(`${normalize(path.relative(root, dir))}: diretorio ilegivel na varredura de fronteiras.`);
    return files;
  }

  for (const entry of entries) {
    if (entry.name === "node_modules") continue;
    const fullPath = path.join(dir, entry.name);
    const relative = normalize(path.relative(root, fullPath));

    if (entry.isSymbolicLink()) {
      let stat: fs.Stats;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        violations.push(`${relative}: symlink quebrado em area de fronteira transversal.`);
        continue;
      }
      if (stat.isDirectory()) {
        violations.push(`${relative}: symlink de diretorio nao pode esconder codigo da varredura de fronteiras.`);
        continue;
      }
      if (stat.isFile() && CODE_FILE_RE.test(entry.name)) files.push(fullPath);
      continue;
    }
    if (entry.isDirectory()) {
      files.push(...walk(root, fullPath, violations));
      continue;
    }
    if (entry.isFile() && CODE_FILE_RE.test(entry.name)) {
      files.push(fullPath);
    }
  }

  return files;
}

function existsAsDir(root: string, relativeDir: string): "ok" | "missing" | "symlink" {
  const full = path.join(root, relativeDir);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(full);
  } catch {
    return "missing";
  }
  if (stat.isSymbolicLink()) return "symlink";
  return stat.isDirectory() ? "ok" : "missing";
}

/* ------------------------------------------------------------------ */
/* Regras.                                                             */
/* ------------------------------------------------------------------ */

interface FileScan {
  relative: string;
  refs: SpecifierRef[];
  tokens: Token[];
}

function scanFile(root: string, filePath: string): FileScan {
  const relative = normalize(path.relative(root, filePath));
  const content = fs.readFileSync(filePath, "utf8");
  const tokens = tokenize(content);
  const scope = collectLiteralScope(tokens);
  return { relative, refs: extractSpecifiers(tokens, scope), tokens };
}

/** Prefixo dinamico aponta para zona proibida mesmo sem resolver o resto. */
function dynamicPrefixTarget(prefix: string, fromRelativeFile: string): string | null {
  if (!prefix) return null;
  // completa o prefixo com um segmento sentinela para julgar a zona
  const probe = prefix.endsWith("/") ? `${prefix}__probe__` : `${prefix}/__probe__`;
  return resolveSpecifierTarget(probe, fromRelativeFile);
}

export function collectViolations(root: string): string[] {
  const violations: string[] = [];
  const push = (violation: string) => {
    if (!violations.includes(violation)) violations.push(violation);
  };

  for (const corePath of CORE_DOMAIN_PATHS) {
    const state = existsAsDir(root, corePath);
    if (state === "missing") push(`Core transversal ausente: ${corePath}`);
    else if (state === "symlink") push(`Core transversal nao pode ser symlink: ${corePath}`);
  }

  const scanCache = new Map<string, FileScan>();
  const scan = (filePath: string): FileScan => {
    const cached = scanCache.get(filePath);
    if (cached) return cached;
    const result = scanFile(root, filePath);
    scanCache.set(filePath, result);
    return result;
  };

  const targetsOf = (file: FileScan): Array<{ target: string | null; ref: SpecifierRef }> =>
    file.refs.map((ref) => ({
      ref,
      target:
        ref.specifier !== null
          ? resolveSpecifierTarget(ref.specifier, file.relative)
          : dynamicPrefixTarget(ref.prefix, file.relative),
    }));

  // --- modulos transversais ---
  for (const moduleName of TRANSVERSAL_MODULES) {
    const moduleRoot = `src/modules/${moduleName}`;
    const state = existsAsDir(root, moduleRoot);
    if (state === "missing") {
      push(`Modulo transversal ausente: ${moduleRoot}`);
      continue;
    }
    if (state === "symlink") {
      push(`Modulo transversal nao pode ser symlink: ${moduleRoot}`);
      continue;
    }

    const walkViolations: string[] = [];
    for (const filePath of walk(root, path.join(root, moduleRoot), walkViolations)) {
      const file = scan(filePath);

      for (const { target, ref } of targetsOf(file)) {
        const shown = ref.specifier ?? `${ref.prefix}...`;
        if (ref.specifier !== null && /^@supabase\/supabase-js(\/|$)/.test(ref.specifier.replace(/\\/g, "/"))) {
          push(`${file.relative}: modulo transversal nao pode acessar Supabase direto (${shown}). Use service/repository em core.`);
          continue;
        }
        if (!target) continue;

        if (isUnder(target, "src/modules") && !isUnder(target, moduleRoot)) {
          const other = target.split("/")[2] ?? target;
          push(
            ref.kind === "dynamic"
              ? `${file.relative}: modulo transversal nao pode importar dinamicamente outro modulo (${other} via ${shown}). Use core/*.`
              : `${file.relative}: modulo transversal nao pode importar outro modulo (${other} via ${shown}). Use core/*.`,
          );
        }
        if (isUnder(target, "src/integrations/supabase")) {
          push(`${file.relative}: modulo transversal nao pode acessar Supabase direto (${shown}). Use service/repository em core.`);
        }
        if (isUnder(target, "src/core/community") && target !== CANONICAL_COMMUNITY_LAUNCH) {
          push(`${file.relative}: modulo transversal nao deve importar @/core/community/* (${shown}). Use core/community-* ou outro owner canonico.`);
        }
      }

      if (hasDirectDbAccess(file.tokens)) {
        push(`${file.relative}: modulo transversal nao pode acessar Supabase direto. Use service/repository em core.`);
      }
    }
    walkViolations.forEach(push);
  }

  // --- agregador legado e barrel proibidos em app/core/shared ---
  for (const scanRoot of ["src/app", "src/core", "src/shared"]) {
    if (existsAsDir(root, scanRoot) !== "ok") continue;
    const walkViolations: string[] = [];
    for (const filePath of walk(root, path.join(root, scanRoot), walkViolations)) {
      const file = scan(filePath);
      for (const { target, ref } of targetsOf(file)) {
        if (!target) continue;
        const shown = ref.specifier ?? `${ref.prefix}...`;
        if (isUnder(target, "src/modules/community")) {
          push(`${file.relative}: import do agregador legado @/modules/community proibido (${shown}). Use community-feed/community-alerts/etc ou core/*.`);
        }
        if (target === "src/core/community") {
          push(`${file.relative}: import do barrel @/core/community proibido (${shown}). Use subdominio explicito em core/* ou modulo transversal.`);
        }
      }
    }
    walkViolations.forEach(push);
  }

  // --- core/community/* proibido fora dos dominios de compatibilidade ---
  const externalRoots = [
    "src/app",
    "src/shared",
    "src/modules/business",
    "src/modules/classifieds",
    "src/modules/mobility",
    "src/modules/professionals",
    "src/modules/profile",
  ];
  for (const scanRoot of externalRoots) {
    if (existsAsDir(root, scanRoot) !== "ok") continue;
    const walkViolations: string[] = [];
    for (const filePath of walk(root, path.join(root, scanRoot), walkViolations)) {
      const file = scan(filePath);
      for (const { target, ref } of targetsOf(file)) {
        if (!target) continue;
        if (isUnder(target, "src/core/community") && target !== CANONICAL_COMMUNITY_LAUNCH) {
          const shown = ref.specifier ?? `${ref.prefix}...`;
          push(`${file.relative}: import direto de @/core/community/* proibido fora dos dominios de compatibilidade (${shown}). Use core/community-*, core/social, core/posts, core/profiles ou core/routing.`);
        }
      }
    }
    walkViolations.forEach(push);
  }

  return violations;
}

function main() {
  const violations = collectViolations(process.cwd());

  if (violations.length > 0) {
    console.error("Community transversal boundary violations:\n");
    for (const violation of violations) {
      console.error(`- ${violation}`);
    }
    process.exit(1);
  }

  console.log("Community transversal boundaries valid; the documented community launch config remains the only cross-domain core/community contract.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
