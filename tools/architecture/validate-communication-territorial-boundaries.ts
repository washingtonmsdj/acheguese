import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, posix, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Gate de fronteiras de communication-territorial (fail-closed).
 *
 * Regras (SSOT):
 * 1. UI do modulo nao acessa Supabase direto (import de src/integrations/**,
 *    pacote supabase, ou chamada .from()/.rpc() em qualquer grafia);
 *    acesso vai pelos services de core/communication-territorial.
 * 2. O modulo nao importa outros modules/* (alias ou relativo resolvido).
 * 3. Funcoes internas de distribuicao nao ficam expostas (GRANT EXECUTE)
 *    para PUBLIC/anon/authenticated ao fim da linhagem de migrations,
 *    avaliado por papel e na ordem real dos statements.
 *
 * Qualquer grafia equivalente conta: extensoes .mts/.cts/.js/.jsx/.mjs/.cjs,
 * import relativo/side-effect/dinamico/require/vi.mock, template literal,
 * concatenacao de literais, variavel inicializada com literal, backslash,
 * query/hash, barrel e /index. Comentarios nao geram nem escondem violacao.
 * Symlink ou arvore ausente e violacao (nunca verde silencioso).
 */

const MODULE_REL = "src/modules/communication-territorial";
const MODULE_NAME = "communication-territorial";
const MIGRATIONS_REL = "supabase/migrations";
const SOURCE_EXTENSIONS = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

const INTERNAL_DB_FUNCTIONS = [
  "communication_upsert_default_distribution",
  "communication_distribution_relevance_score",
  "communication_distribution_rank_score",
  "communication_distribution_rank_reason",
] as const;

const EXPOSED_ROLES = new Set(["PUBLIC", "ANON", "AUTHENTICATED"]);

// ---------------------------------------------------------------------------
// Lexer minimo: mascara comentarios (preserva strings e posicoes) e registra
// os spans de string para nao casar padroes dentro de literais.
// ---------------------------------------------------------------------------

type StringSpan = { start: number; end: number };

function maskComments(source: string): { code: string; stringSpans: StringSpan[] } {
  const out = source.split("");
  const stringSpans: StringSpan[] = [];
  const blank = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (out[i] !== "\n") out[i] = " ";
  };
  let i = 0;
  let prevSignificant = "";
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1] ?? "";
    if (ch === "/" && next === "/") {
      const start = i;
      while (i < source.length && source[i] !== "\n") i++;
      blank(start, i);
      continue;
    }
    if (ch === "/" && next === "*") {
      const start = i;
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
      i = Math.min(i + 2, source.length);
      blank(start, i);
      continue;
    }
    if (ch === "'" || ch === '"') {
      const start = i;
      i++;
      // Literal de uma linha: newline encerra (tolera apostrofo em texto JSX).
      while (i < source.length && source[i] !== ch && source[i] !== "\n") {
        if (source[i] === "\\") i++;
        i++;
      }
      if (source[i] === ch) i++;
      stringSpans.push({ start, end: i });
      prevSignificant = ch;
      continue;
    }
    if (ch === "`") {
      const start = i;
      i++;
      let depth = 0;
      while (i < source.length) {
        if (source[i] === "\\") { i += 2; continue; }
        if (depth === 0 && source[i] === "`") { i++; break; }
        if (source[i] === "$" && source[i + 1] === "{") { depth++; i += 2; continue; }
        if (depth > 0 && source[i] === "{") depth++;
        if (depth > 0 && source[i] === "}") depth--;
        i++;
      }
      stringSpans.push({ start, end: i });
      prevSignificant = "`";
      continue;
    }
    if (ch === "/" && /[(=,:;!&|?{}[\]+\-*%<>^~]/.test(prevSignificant || "(")) {
      // Possivel regex literal: so vale se fechar na mesma linha.
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < source.length && source[j] !== "\n") {
        if (source[j] === "\\") { j += 2; continue; }
        if (source[j] === "[") inClass = true;
        else if (source[j] === "]") inClass = false;
        else if (source[j] === "/" && !inClass) { closed = true; break; }
        j++;
      }
      if (closed) {
        stringSpans.push({ start: i, end: j + 1 });
        prevSignificant = "/";
        i = j + 1;
        continue;
      }
    }
    if (!/\s/.test(ch)) prevSignificant = ch;
    i++;
  }
  return { code: out.join(""), stringSpans };
}

function insideString(spans: StringSpan[], index: number): boolean {
  return spans.some((s) => index > s.start && index < s.end);
}

// ---------------------------------------------------------------------------
// Literais de string (simples, template sem interpolacao, concatenacao,
// variavel inicializada com literal).
// ---------------------------------------------------------------------------

function parseLiteral(code: string, at: number): { value: string; end: number } | null {
  let i = at;
  while (i < code.length && /\s/.test(code[i])) i++;
  const quote = code[i];
  if (quote !== "'" && quote !== '"' && quote !== "`") return null;
  i++;
  let value = "";
  while (i < code.length && code[i] !== quote) {
    const ch = code[i];
    if (ch === "\n" && quote !== "`") return null;
    if (quote === "`" && ch === "$" && code[i + 1] === "{") return null;
    if (ch === "\\") {
      const esc = code[i + 1] ?? "";
      value += esc === "n" ? "\n" : esc === "t" ? "\t" : esc;
      i += 2;
      continue;
    }
    value += ch;
    i++;
  }
  if (code[i] !== quote) return null;
  return { value, end: i + 1 };
}

/** Expressao literal: literal ( + literal )* ou variavel de literal. */
function parseLiteralExpr(
  code: string,
  at: number,
  vars: Map<string, string>,
): string | null {
  let i = at;
  while (i < code.length && /\s/.test(code[i])) i++;
  const ident = /^[A-Za-z_$][\w$]*/.exec(code.slice(i));
  if (ident && vars.has(ident[0])) {
    const rest = code.slice(i + ident[0].length);
    if (/^\s*(?:\)|,|;|\bas\b)/.test(rest)) return vars.get(ident[0])!;
  }
  const first = parseLiteral(code, i);
  if (!first) return null;
  let value = first.value;
  i = first.end;
  for (;;) {
    const plus = /^\s*\+\s*/.exec(code.slice(i));
    if (!plus) break;
    const part = parseLiteral(code, i + plus[0].length);
    if (!part) return null;
    value += part.value;
    i = part.end;
  }
  return value;
}

function collectLiteralVars(code: string, spans: StringSpan[]): Map<string, string> {
  const vars = new Map<string, string>();
  const decl = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=(?!=)/g;
  let m: RegExpExecArray | null;
  while ((m = decl.exec(code))) {
    if (insideString(spans, m.index)) continue;
    const value = parseLiteralExpr(code, decl.lastIndex, vars);
    if (value !== null) vars.set(m[1], value);
  }
  return vars;
}

function extractSpecifiers(code: string, spans: StringSpan[]): string[] {
  const vars = collectLiteralVars(code, spans);
  const specifiers: string[] = [];
  const contexts = [
    /\bfrom\s*/g,
    /\bimport\s*\(\s*/g,
    /\bimport\s+(?=['"`])/g,
    /\brequire\s*\(\s*/g,
    /\b(?:vi|jest)\s*\.\s*(?:mock|doMock|importActual|importMock)\s*\(\s*/g,
  ];
  for (const ctx of contexts) {
    let m: RegExpExecArray | null;
    while ((m = ctx.exec(code))) {
      if (insideString(spans, m.index)) continue;
      const value = parseLiteralExpr(code, ctx.lastIndex, vars);
      if (value !== null) specifiers.push(value);
    }
  }
  return specifiers;
}

/** Resolve o specifier para caminho posix relativo a raiz (ou null se bare). */
function resolveSpecifier(relFile: string, specifier: string): string | null {
  let spec = specifier.replace(/\\/g, "/").split(/[?#]/)[0];
  spec = spec.replace(/\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, "").replace(/\/index$/, "");
  if (spec.startsWith("@/")) return posix.normalize(`src/${spec.slice(2)}`);
  if (spec === "@") return "src";
  if (spec.startsWith("./") || spec.startsWith("../")) {
    return posix.normalize(posix.join(posix.dirname(relFile), spec));
  }
  if (spec.startsWith("/src/")) return posix.normalize(spec.slice(1));
  if (spec.startsWith("src/")) return posix.normalize(spec);
  return null;
}

const MSG_SUPABASE =
  "UI de communication-territorial nao pode acessar Supabase diretamente; use core/communication-territorial services.";
const MSG_MODULE = "communication-territorial nao deve importar outros modules/* diretamente.";

export function findCommunicationBoundaryViolations(
  relFile: string,
  source: string,
): string[] {
  const { code, stringSpans } = maskComments(source);
  const violations: string[] = [];

  for (const specifier of extractSpecifiers(code, stringSpans)) {
    const resolved = resolveSpecifier(relFile, specifier);
    const segments = specifier.replace(/\\/g, "/").split("/");
    const supabasePackage = segments.some((s) => /^supabase($|-)/i.test(s) || s === "@supabase");
    if (
      supabasePackage ||
      resolved === "src/integrations" ||
      resolved?.startsWith("src/integrations/")
    ) {
      violations.push(`${relFile}: ${MSG_SUPABASE} (${specifier})`);
      continue;
    }
    if (resolved === "src/modules") {
      violations.push(`${relFile}: ${MSG_MODULE} (${specifier})`);
      continue;
    }
    const other = resolved ? /^src\/modules\/([^/]+)(?:\/|$)/.exec(resolved) : null;
    if (other && other[1] !== MODULE_NAME) {
      violations.push(`${relFile}: ${MSG_MODULE} (${specifier})`);
    }
  }

  // Chamada direta .from()/.rpc() em qualquer grafia (dot, colchete,
  // optional chain, comentario/espaco entre membros, generico).
  const memberPatterns = [
    /(?:\?\.|\.)\s*(from|rpc)\s*(?:<[^;(){}]*>)?\s*(?:\?\.)?\s*\(/g,
    /(?:\?\.)?\s*\[\s*(['"`])(from|rpc)\1\s*\]\s*(?:\?\.)?\s*\(/g,
  ];
  for (const pattern of memberPatterns) {
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(code))) {
      if (insideString(stringSpans, m.index)) continue;
      // Array.from/Buffer.from sao legitimos e nao sao Supabase.
      const before = code.slice(Math.max(0, m.index - 16), m.index);
      if (/\b(?:Array|Buffer)\s*$/.test(before)) continue;
      violations.push(`${relFile}: ${MSG_SUPABASE} (.${m[2] ?? m[1]}())`);
    }
  }

  return [...new Set(violations)];
}

// ---------------------------------------------------------------------------
// Grants das funcoes internas nas migrations (ordem e papel importam).
// ---------------------------------------------------------------------------

function maskSqlComments(source: string): string {
  const out = source.split("");
  const blank = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (out[i] !== "\n") out[i] = " ";
  };
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "'" || ch === '"') {
      i++;
      while (i < source.length && source[i] !== ch) i++;
      i++;
      continue;
    }
    if (ch === "-" && source[i + 1] === "-") {
      const start = i;
      while (i < source.length && source[i] !== "\n") i++;
      blank(start, i);
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      const start = i;
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
      i = Math.min(i + 2, source.length);
      blank(start, i);
      continue;
    }
    i++;
  }
  return out.join("");
}

const unquote = (ident: string) => ident.replace(/^"|"$/g, "").toLowerCase();

export function findExposedInternalDbFunctions(
  migrations: Array<{ file: string; source: string }>,
): string[] {
  // funcao -> papel -> arquivo do GRANT vigente
  const exposed = new Map<string, Map<string, string>>();
  const statement =
    /\b(GRANT|REVOKE)\s+(?:EXECUTE|ALL(?:\s+PRIVILEGES)?)\s+ON\s+(?:FUNCTION\s+("[^"]+"|[\w$]+)(?:\s*\.\s*("[^"]+"|[\w$]+))?\s*\(|ALL\s+FUNCTIONS\s+IN\s+SCHEMA\s+("[^"]+"|[\w$]+))[^;]*?\b(?:TO|FROM)\s+([^;]+);/gi;

  for (const { file, source } of migrations) {
    const code = maskSqlComments(source);
    let m: RegExpExecArray | null;
    statement.lastIndex = 0;
    while ((m = statement.exec(code))) {
      const [, verb, first, second, allSchema, roleList] = m;
      let functions: string[];
      if (allSchema !== undefined) {
        if (unquote(allSchema) !== "public") continue;
        functions = [...INTERNAL_DB_FUNCTIONS];
      } else {
        const schema = second !== undefined ? unquote(first) : "public";
        const name = unquote(second ?? first);
        if (schema !== "public") continue;
        if (!(INTERNAL_DB_FUNCTIONS as readonly string[]).includes(name)) continue;
        functions = [name];
      }
      const roles = roleList
        .split(",")
        .map((r) => r.trim().replace(/^GROUP\s+/i, "").replace(/\s+WITH\b.*$/i, ""))
        .map((r) => unquote(r).toUpperCase())
        .filter((r) => EXPOSED_ROLES.has(r));
      for (const fn of functions) {
        if (!exposed.has(fn)) exposed.set(fn, new Map());
        const byRole = exposed.get(fn)!;
        for (const role of roles) {
          if (verb.toUpperCase() === "GRANT") byRole.set(role, file);
          else byRole.delete(role);
        }
      }
    }
  }

  const violations: string[] = [];
  for (const [fn, byRole] of exposed) {
    for (const [role, file] of byRole) {
      violations.push(
        `${file}: funcao interna ${fn} nao pode ficar exposta para ${role}.`,
      );
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------
// Coleta na arvore (fail-closed: ausente/symlink/ilegivel e violacao).
// ---------------------------------------------------------------------------

export function collectCommunicationBoundaryViolations(root: string): string[] {
  const violations: string[] = [];
  const moduleRoot = join(root, MODULE_REL);

  const walk = (dir: string): void => {
    let entries: string[];
    try {
      entries = readdirSync(dir).sort();
    } catch {
      violations.push(`${relative(root, dir)}: arvore do modulo ausente ou ilegivel.`);
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry);
      const rel = relative(root, full).split("\\").join("/");
      let stats;
      try {
        stats = lstatSync(full);
      } catch {
        violations.push(`${rel}: entrada ilegivel.`);
        continue;
      }
      if (stats.isSymbolicLink()) {
        violations.push(`${rel}: symlink nao auditavel dentro do modulo.`);
        continue;
      }
      if (stats.isDirectory()) {
        if (entry === "node_modules") {
          violations.push(`${rel}: node_modules dentro do modulo nao e auditavel.`);
          continue;
        }
        walk(full);
      } else if (SOURCE_EXTENSIONS.test(entry)) {
        try {
          violations.push(
            ...findCommunicationBoundaryViolations(rel, readFileSync(full, "utf8")),
          );
        } catch {
          violations.push(`${rel}: arquivo ilegivel.`);
        }
      }
    }
  };
  walk(moduleRoot);

  const migrationsRoot = join(root, MIGRATIONS_REL);
  let migrationEntries: string[] = [];
  try {
    migrationEntries = readdirSync(migrationsRoot).sort();
  } catch {
    violations.push(`${MIGRATIONS_REL}: diretorio de migrations ausente ou ilegivel.`);
  }
  const migrations: Array<{ file: string; source: string }> = [];
  for (const entry of migrationEntries) {
    if (!entry.endsWith(".sql")) continue;
    const full = join(migrationsRoot, entry);
    const rel = `${MIGRATIONS_REL}/${entry}`;
    try {
      if (lstatSync(full).isSymbolicLink()) {
        violations.push(`${rel}: symlink nao auditavel em migrations.`);
        continue;
      }
      migrations.push({ file: rel, source: readFileSync(full, "utf8") });
    } catch {
      violations.push(`${rel}: migration ilegivel.`);
    }
  }
  violations.push(...findExposedInternalDbFunctions(migrations));

  return violations;
}

function main(): void {
  const violations = collectCommunicationBoundaryViolations(process.cwd());
  if (violations.length) {
    console.error(
      "Communication Territorial boundary violations:\n" + violations.join("\n"),
    );
    process.exit(1);
  }
  console.log("Communication Territorial boundaries OK");
}

const invokedAsScript =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (invokedAsScript) {
  main();
}
