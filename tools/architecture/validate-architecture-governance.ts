#!/usr/bin/env tsx

/**
 * Gate de governanca de arquitetura (ssot-enforcement.yml).
 *
 * Fail-closed: nenhuma regra depende da grafia exata. Comentarios sao
 * mascarados por lexer (sem esconder codigo entre marcadores de comentario
 * dentro de strings, e sem gerar violacao a partir de comentario),
 * specifiers sao resolvidos em qualquer forma estatica (aspas, template sem
 * interpolacao, concatenacao, variavel inicializada com literal, backslash,
 * query/hash, relativo ou "@/"), chamadas de membro aceitam
 * dot/bracket/optional-chain/generico/comentario, e a arvore escaneada
 * inclui .mts/.cts/.mjs/.cjs e diretorios ocultos. Symlink, arvore
 * ausente/ilegivel e registry apontando para caminho morto sao violacoes
 * explicitas, nunca silencio verde. A raiz vem do proprio arquivo, nao do
 * cwd: rodar de outro diretorio nao escaneia a arvore errada.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  DOMAIN_REGISTRY,
  GOVERNANCE_ALLOWED_DB_PATH_MARKERS,
  type DomainRegistryEntry,
} from "./architecture-registry";

export type ViolationKind =
  | "db-boundary"
  | "cross-module-import"
  | "parallel-service"
  | "duplicate-type"
  | "business-logic-in-ui"
  | "scan-integrity";

export interface Violation {
  kind: ViolationKind;
  file: string;
  message: string;
}

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const CODE_FILE_RE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const SKIPPED_DIRS = new Set(["node_modules", ".git", "dist", "build"]);
const SUPABASE_METHODS = [
  "from",
  "rpc",
  "channel",
  "functions",
  "auth",
  "storage",
  "removeChannel",
  "schema",
];
const NOTIFICATION_TABLES = new Set(["notifications", "user_notification_settings"]);
const NOTIFICATION_RPCS = new Set([
  "create_notification",
  "get_unread_count",
  "mark_notification_as_read",
  "mark_all_notifications_as_read",
  "cleanup_old_notifications",
]);
const FAMILY_TABLES = new Set([
  "family_connections",
  "family_locations",
  "family_location_sharing_settings",
  "family_geofences",
  "family_location_alerts",
]);
const FAMILY_TABLE_KEYS = new Set([
  "connections",
  "locations",
  "locationSharingSettings",
  "geofences",
  "alerts",
]);
const BUSINESS_RULE_RE =
  /(if\s*\(|\?\s*)(?=.*\b(profile|activeProfile|user|account|business|driver|subscription|verification)\b)(?=.*\b(verified|is_verified|is_suspended|plan|role|profile_type|status|type)\b)/;
const SERVICE_FILE_RE =
  /(?:^|\/)([^/]+Service(?:\.impl)?\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs))$/i;
const NOTIFICATION_DB_ALLOWED_FILES = new Set([
  "src/core/notifications/services/NotificationService.ts",
  "src/core/admin/services/AdminNotificationsService.ts",
]);
const FAMILY_DB_ALLOWED_FILES = new Set([
  "src/core/family/services/FamilyService.ts",
]);

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

// ---------------------------------------------------------------------------
// Lexer minimo: mascara comentarios preservando posicoes; registra spans de
// string para que padroes dentro de literal nao contem como codigo.
// ---------------------------------------------------------------------------

export interface LexedSource {
  /** Comentarios viram espacos; strings intactas. */
  masked: string;
  /** Como masked, mas conteudo de strings tambem vira espacos. */
  codeOnly: string;
  stringSpans: Array<[number, number]>;
}

export function lexSource(content: string): LexedSource {
  const masked = content.split("");
  const codeOnly = content.split("");
  const stringSpans: Array<[number, number]> = [];
  let i = 0;
  while (i < content.length) {
    const ch = content[i];
    const next = content[i + 1] ?? "";
    if (ch === "/" && next === "/") {
      while (i < content.length && content[i] !== "\n") {
        masked[i] = " ";
        codeOnly[i] = " ";
        i += 1;
      }
      continue;
    }
    if (ch === "/" && next === "*") {
      const start = i;
      i += 2;
      while (
        i < content.length &&
        !(content[i] === "*" && content[i + 1] === "/")
      ) {
        i += 1;
      }
      i = Math.min(i + 2, content.length);
      for (let j = start; j < i; j += 1) {
        if (content[j] !== "\n") {
          masked[j] = " ";
          codeOnly[j] = " ";
        }
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const start = i;
      i += 1;
      while (i < content.length) {
        if (content[i] === "\\") {
          i += 2;
          continue;
        }
        if (content[i] === ch) {
          i += 1;
          break;
        }
        if (ch !== "`" && content[i] === "\n") break;
        i += 1;
      }
      stringSpans.push([start, i]);
      for (let j = start + 1; j < i - 1; j += 1) {
        if (content[j] !== "\n") codeOnly[j] = " ";
      }
      continue;
    }
    i += 1;
  }
  return { masked: masked.join(""), codeOnly: codeOnly.join(""), stringSpans };
}

function insideString(spans: Array<[number, number]>, pos: number): boolean {
  return spans.some(([start, end]) => pos > start && pos < end);
}

// ---------------------------------------------------------------------------
// Expressoes string estaticas: literal, template sem interpolacao,
// concatenacao, parenteses, `as const/never/...`, variavel literal.
// ---------------------------------------------------------------------------

function parseStringLiteral(
  text: string,
  start: number,
): { value: string; end: number } | null {
  const quote = text[start];
  if (quote !== '"' && quote !== "'" && quote !== "`") return null;
  let value = "";
  let i = start + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      const escaped = text[i + 1] ?? "";
      value += escaped === "n" ? "\n" : escaped === "t" ? "\t" : escaped;
      i += 2;
      continue;
    }
    if (ch === quote) return { value, end: i + 1 };
    if (quote === "`" && ch === "$" && text[i + 1] === "{") return null;
    if (quote !== "`" && ch === "\n") return null;
    value += ch;
    i += 1;
  }
  return null;
}

function skipWs(text: string, pos: number): number {
  let i = pos;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  return i;
}

export function parseStringExpr(
  text: string,
  start: number,
  vars: Map<string, string>,
): { value: string; end: number } | null {
  let i = skipWs(text, start);
  let parens = 0;
  while (text[i] === "(") {
    parens += 1;
    i = skipWs(text, i + 1);
  }
  let value: string | null = null;
  for (;;) {
    i = skipWs(text, i);
    const literal = parseStringLiteral(text, i);
    if (literal) {
      value = (value ?? "") + literal.value;
      i = literal.end;
    } else {
      const ident = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
      if (!ident || !vars.has(ident[0])) return null;
      value = (value ?? "") + vars.get(ident[0])!;
      i += ident[0].length;
    }
    i = skipWs(text, i);
    const cast = /^as\s+[A-Za-z_$][\w$<>[\],\s|&.]*/.exec(text.slice(i));
    if (cast) i = skipWs(text, i + cast[0].length);
    if (text[i] === "+") {
      i += 1;
      continue;
    }
    break;
  }
  while (parens > 0) {
    i = skipWs(text, i);
    if (text[i] !== ")") break;
    parens -= 1;
    i += 1;
  }
  return value === null ? null : { value, end: i };
}

function collectStringVars(lexed: LexedSource): Map<string, string> {
  const vars = new Map<string, string>();
  const declRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=/g;
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const match of lexed.codeOnly.matchAll(declRe)) {
      if (vars.has(match[1])) continue;
      const parsed = parseStringExpr(
        lexed.masked,
        match.index + match[0].length,
        vars,
      );
      if (parsed) {
        vars.set(match[1], parsed.value);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return vars;
}

// ---------------------------------------------------------------------------
// Specifiers e resolucao lexical (sem exigir que o alvo exista)
// ---------------------------------------------------------------------------

export interface ExtractedSpecifier {
  specifier: string;
  /** vi.mock/jest.mock substitui o modulo: nao e import do client real. */
  isMock: boolean;
}

export function extractSpecifiers(
  lexed: LexedSource,
  vars: Map<string, string>,
): ExtractedSpecifier[] {
  const specifiers: ExtractedSpecifier[] = [];
  const contexts: Array<{ re: RegExp; isMock: boolean }> = [
    { re: /\bfrom\s*/g, isMock: false },
    { re: /\bimport\s*(?=\()/g, isMock: false },
    { re: /\bimport\s+(?=["'`])/g, isMock: false },
    { re: /\brequire\s*\(/g, isMock: false },
    { re: /\b(?:vi|jest)\s*\.\s*mock\s*\(/g, isMock: true },
  ];
  for (const { re, isMock } of contexts) {
    for (const match of lexed.codeOnly.matchAll(re)) {
      let pos = match.index + match[0].length;
      if (lexed.codeOnly[pos - 1] === "(") pos = skipWs(lexed.masked, pos);
      const parsed = parseStringExpr(lexed.masked, pos, vars);
      if (parsed) specifiers.push({ specifier: parsed.value, isMock });
    }
  }
  return specifiers;
}

export function resolveSpecifierToPath(
  relativeFile: string,
  specifier: string,
): string | null {
  const clean = normalize(specifier).split(/[?#]/)[0];
  let resolved: string;
  if (clean.startsWith("@/")) {
    resolved = `src/${clean.slice(2)}`;
  } else if (clean === "@") {
    resolved = "src";
  } else if (
    clean.startsWith("./") ||
    clean.startsWith("../") ||
    clean === "." ||
    clean === ".."
  ) {
    resolved = normalize(
      path.posix.join(path.posix.dirname(normalize(relativeFile)), clean),
    );
  } else {
    return null;
  }
  return resolved.replace(/\/+$/, "").replace(/\/index$/, "");
}

function isSupabaseSpecifier(relativeFile: string, specifier: string): boolean {
  const clean = normalize(specifier).split(/[?#]/)[0];
  if (
    clean === "@supabase/supabase-js" ||
    clean.startsWith("@supabase/supabase-js/")
  ) {
    return true;
  }
  const resolved = resolveSpecifierToPath(relativeFile, specifier);
  if (!resolved) return false;
  return (
    resolved === "src/integrations" ||
    resolved === "src/integrations/supabase" ||
    resolved.startsWith("src/integrations/supabase/")
  );
}

// ---------------------------------------------------------------------------
// Identificadores ligados ao client Supabase
// ---------------------------------------------------------------------------

function collectSupabaseIdents(
  relativeFile: string,
  lexed: LexedSource,
  vars: Map<string, string>,
): Set<string> {
  const bound = new Set<string>(["supabase"]);
  const importRe = /\bimport\s+([\s\S]*?)\s+from\s*/g;
  for (const match of lexed.codeOnly.matchAll(importRe)) {
    const parsed = parseStringExpr(
      lexed.masked,
      match.index + match[0].length,
      vars,
    );
    if (!parsed || !isSupabaseSpecifier(relativeFile, parsed.value)) continue;
    const clause = match[1];
    const namespace = /\*\s+as\s+([A-Za-z_$][\w$]*)/.exec(clause);
    if (namespace) bound.add(`${namespace[1]}.supabase`);
    const named = /\{([\s\S]*?)\}/.exec(clause);
    if (named) {
      for (const part of named[1].split(",")) {
        const alias =
          /^\s*(?:type\s+)?supabase\s+as\s+([A-Za-z_$][\w$]*)\s*$/.exec(part);
        if (alias) bound.add(alias[1]);
      }
    }
    const defaultImport = /^\s*(?:type\s+)?([A-Za-z_$][\w$]*)\s*(?:,|$)/.exec(
      clause,
    );
    if (defaultImport && !clause.trimStart().startsWith("{")) {
      bound.add(defaultImport[1]);
    }
  }
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    const aliasRe =
      /\b(?:const|let|var)\s+(?:\{\s*supabase\s*:\s*([A-Za-z_$][\w$]*)\s*\}|([A-Za-z_$][\w$]*))\s*(?::[^=;]+)?=\s*(?:await\s+)?\(?\s*([A-Za-z_$][\w$]*(?:\s*\.\s*supabase)?)\b/g;
    for (const match of lexed.codeOnly.matchAll(aliasRe)) {
      const target = match[1] ?? match[2];
      const source = match[3].replace(/\s+/g, "");
      if (target && bound.has(source) && !bound.has(target)) {
        bound.add(target);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return bound;
}

// ---------------------------------------------------------------------------
// Chamadas de membro .from/.rpc/... em qualquer grafia
// ---------------------------------------------------------------------------

interface MemberCall {
  method: string;
  receiver: string | null;
  argPos: number;
}

function findMemberCalls(lexed: LexedSource): MemberCall[] {
  const calls: MemberCall[] = [];
  const methods = SUPABASE_METHODS.join("|");
  const dotRe = new RegExp(
    `(?:\\?\\.|\\.)\\s*(${methods})\\s*(?:<[^;()]*>)?\\s*(?:\\?\\.)?\\s*\\(`,
    "g",
  );
  const bracketRe = new RegExp(
    `(?:\\?\\.|\\.)?\\s*\\[\\s*(["'\`])\\s*(${methods})\\s*\\1\\s*\\]\\s*(?:\\?\\.)?\\s*\\(`,
    "g",
  );
  const collect = (re: RegExp, methodGroup: number) => {
    for (const match of lexed.masked.matchAll(re)) {
      if (insideString(lexed.stringSpans, match.index)) continue;
      const before = lexed.masked.slice(
        Math.max(0, match.index - 120),
        match.index,
      );
      const receiverMatch =
        /\(?\s*([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*)(?:\s+as\s+[^()]+)?\)?\s*$/.exec(
          before,
        );
      calls.push({
        method: match[methodGroup],
        receiver: receiverMatch
          ? receiverMatch[1].replace(/\s+/g, "")
          : null,
        argPos: match.index + match[0].length,
      });
    }
  };
  collect(dotRe, 1);
  collect(bracketRe, 2);
  return calls;
}

function isBoundaryFile(relativeFile: string): boolean {
  const normalized = normalize(relativeFile);
  return (
    normalized.startsWith("src/app/") ||
    normalized.startsWith("src/shared/") ||
    normalized.includes("/hooks/") ||
    normalized.includes("/pages/") ||
    normalized.includes("/components/") ||
    normalized.includes("/utils/")
  );
}

function hasAllowedDbMarker(relativeFile: string): boolean {
  const normalized = normalize(relativeFile);
  return GOVERNANCE_ALLOWED_DB_PATH_MARKERS.some((marker) =>
    normalized.includes(marker),
  );
}

/** Regras por arquivo: db-boundary, cross-module, business-logic-in-ui. */
export function analyzeSourceFile(
  relativeFile: string,
  content: string,
): Violation[] {
  const file = normalize(relativeFile);
  const violations: Violation[] = [];
  const lexed = lexSource(content);
  const vars = collectStringVars(lexed);
  const specifiers = extractSpecifiers(lexed, vars);
  const calls = findMemberCalls(lexed);

  if (isBoundaryFile(file) && !hasAllowedDbMarker(file)) {
    const bound = collectSupabaseIdents(file, lexed, vars);
    const importsClient = specifiers.some(
      ({ specifier, isMock }) => !isMock && isSupabaseSpecifier(file, specifier),
    );
    const usesClient = calls.some(
      (call) =>
        call.receiver !== null &&
        (bound.has(call.receiver) || call.receiver.endsWith(".supabase")),
    );
    if (importsClient || usesClient) {
      violations.push({
        kind: "db-boundary",
        file,
        message:
          "Acesso direto ao Supabase fora de services/repositories oficiais.",
      });
    }
  }

  for (const call of calls) {
    if (call.method !== "from" && call.method !== "rpc") continue;
    const argText = lexed.masked.slice(call.argPos, call.argPos + 200);
    const familyKey = /^\s*FAMILY_TABLES\s*\.\s*([A-Za-z_$][\w$]*)/.exec(
      argText,
    );
    const parsed = parseStringExpr(lexed.masked, call.argPos, vars);
    const name = parsed?.value.replace(/^public\./, "") ?? null;

    if (
      name !== null &&
      ((call.method === "from" && NOTIFICATION_TABLES.has(name)) ||
        (call.method === "rpc" && NOTIFICATION_RPCS.has(name))) &&
      !NOTIFICATION_DB_ALLOWED_FILES.has(file)
    ) {
      violations.push({
        kind: "db-boundary",
        file,
        message:
          "Acesso direto ao dominio notifications fora de NotificationService/AdminNotificationsService.",
      });
    }
    if (
      call.method === "from" &&
      ((name !== null && FAMILY_TABLES.has(name)) ||
        (familyKey !== null && FAMILY_TABLE_KEYS.has(familyKey[1]))) &&
      !FAMILY_DB_ALLOWED_FILES.has(file)
    ) {
      violations.push({
        kind: "db-boundary",
        file,
        message: "Acesso direto ao dominio family fora de FamilyService.",
      });
    }
  }

  const moduleMatch = /^src\/modules\/([^/]+)\//.exec(file);
  if (moduleMatch) {
    const currentModule = moduleMatch[1];
    for (const { specifier } of specifiers) {
      const resolved = resolveSpecifierToPath(file, specifier);
      if (!resolved) continue;
      if (resolved === "src/modules") {
        violations.push({
          kind: "cross-module-import",
          file,
          message: `Import do barrel de modulos a partir de ${currentModule}.`,
        });
        continue;
      }
      const other = /^src\/modules\/([^/]+)(?:\/|$)/.exec(resolved);
      if (other && other[1] !== currentModule) {
        violations.push({
          kind: "cross-module-import",
          file,
          message: `Import cruzado entre modulos: ${currentModule} -> ${other[1]}.`,
        });
      }
    }
  }

  if (file.includes("/hooks/") || file.includes("/pages/")) {
    const lines = lexed.codeOnly.split("\n");
    lines.forEach((line, index) => {
      // Condicao if( quebrada em varias linhas nao escapa da regra; janela
      // so ate fechar o parenteses, sem juntar JSX vizinho.
      let candidate = line;
      if (/\bif\s*\(/.test(line)) {
        let depth = 0;
        for (let j = index; j < Math.min(index + 6, lines.length); j += 1) {
          candidate = lines.slice(index, j + 1).join(" ");
          depth =
            (candidate.match(/\(/g) ?? []).length -
            (candidate.match(/\)/g) ?? []).length;
          if (depth <= 0) break;
        }
      }
      if (BUSINESS_RULE_RE.test(candidate)) {
        violations.push({
          kind: "business-logic-in-ui",
          file,
          message: `Regra de negocio inline em hook/page: "${line.trim().slice(0, 120)}".`,
        });
      }
    });
  }

  return dedupeViolations(violations);
}

// ---------------------------------------------------------------------------
// Facade legitima: somente import/export. Hint em comentario nao basta se o
// arquivo tem implementacao (antes, o hint sozinho aprovava qualquer coisa).
// ---------------------------------------------------------------------------

export function isFacadeFile(content: string): boolean {
  const { codeOnly } = lexSource(content);
  const code = codeOnly.trim();
  if (!code) return true;
  if (
    /\b(class|function|const|let|var|await|new)\b|=>|\.\s*(from|rpc)\s*\(/.test(
      code,
    )
  ) {
    return false;
  }
  return code
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean)
    .every((statement) => /^(import|export)\b/.test(statement));
}

// ---------------------------------------------------------------------------
// Walk + regras de arvore/registry
// ---------------------------------------------------------------------------

function walkSrc(rootDir: string): { files: string[]; violations: Violation[] } {
  const files: string[] = [];
  const violations: Violation[] = [];
  const srcDir = path.join(rootDir, "src");
  let srcStat: fs.Stats;
  try {
    srcStat = fs.lstatSync(srcDir);
  } catch {
    return {
      files,
      violations: [
        {
          kind: "scan-integrity",
          file: "src",
          message: "Arvore src/ ausente: gate nao pode aprovar sem escanear.",
        },
      ],
    };
  }
  if (srcStat.isSymbolicLink() || !srcStat.isDirectory()) {
    return {
      files,
      violations: [
        {
          kind: "scan-integrity",
          file: "src",
          message: "src/ nao e diretorio real (symlink/arquivo): scan recusado.",
        },
      ],
    };
  }

  const visit = (dir: string, relativeDir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      violations.push({
        kind: "scan-integrity",
        file: relativeDir,
        message: "Diretorio ilegivel durante o scan de governanca.",
      });
      return;
    }
    for (const entry of entries) {
      const relative = `${relativeDir}/${entry.name}`;
      if (entry.isSymbolicLink()) {
        violations.push({
          kind: "scan-integrity",
          file: relative,
          message:
            "Symlink dentro de src/ nao e escaneado: remova ou materialize.",
        });
        continue;
      }
      if (entry.isDirectory()) {
        if (SKIPPED_DIRS.has(entry.name)) {
          violations.push({
            kind: "scan-integrity",
            file: relative,
            message: `Diretorio ${entry.name}/ dentro de src/ fora do scan.`,
          });
          continue;
        }
        visit(path.join(dir, entry.name), relative);
        continue;
      }
      if (entry.isFile() && CODE_FILE_RE.test(entry.name)) {
        files.push(relative);
      }
    }
  };
  visit(srcDir, "src");
  return { files, violations };
}

function canonicalServiceKey(basename: string): string {
  return basename
    .replace(/\.impl\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i, ".ts")
    .replace(/\.(tsx|mts|cts|js|jsx|mjs|cjs)$/i, ".ts")
    .toLowerCase();
}

function lstatOrNull(fullPath: string): fs.Stats | null {
  try {
    return fs.lstatSync(fullPath);
  } catch {
    return null;
  }
}

export function collectViolations(
  rootDir: string = REPO_ROOT,
  registry: DomainRegistryEntry[] = DOMAIN_REGISTRY,
): Violation[] {
  const { files, violations } = walkSrc(rootDir);
  const contents = new Map<string, string>();
  const serviceGroups = new Map<string, string[]>();
  const typeGroups = new Map<string, string[]>();
  const trackedTypeBasenames = new Set(
    registry
      .flatMap((entry) => entry.canonicalTypeBasenames)
      .filter((basename) => basename !== "index.ts" && basename !== "types.ts"),
  );

  for (const relativeFile of files) {
    let content: string;
    try {
      content = fs.readFileSync(path.join(rootDir, relativeFile), "utf-8");
    } catch {
      violations.push({
        kind: "scan-integrity",
        file: relativeFile,
        message: "Arquivo ilegivel durante o scan de governanca.",
      });
      continue;
    }
    contents.set(relativeFile, content);
    violations.push(...analyzeSourceFile(relativeFile, content));

    const serviceMatch = SERVICE_FILE_RE.exec(relativeFile);
    if (serviceMatch) {
      const key = canonicalServiceKey(serviceMatch[1]);
      serviceGroups.set(key, [...(serviceGroups.get(key) ?? []), relativeFile]);
    }
    const baseName = path.posix.basename(relativeFile);
    if (trackedTypeBasenames.has(baseName)) {
      typeGroups.set(baseName, [...(typeGroups.get(baseName) ?? []), relativeFile]);
    }
  }

  // Integridade do registry: caminho morto nao pode aprovar em silencio.
  const explicitSsotPaths = new Set<string>();
  for (const entry of registry) {
    for (const ssotPath of entry.ssotPaths) {
      const normalized = normalize(ssotPath);
      explicitSsotPaths.add(normalized);
      const stat = lstatOrNull(path.join(rootDir, normalized));
      if (!stat || stat.isSymbolicLink() || !stat.isFile()) {
        violations.push({
          kind: "scan-integrity",
          file: normalized,
          message: `ssotPath do registry (${entry.id}) nao existe como arquivo real.`,
        });
      }
    }
    for (const sourceRoot of entry.sourceRoots) {
      const normalized = normalize(sourceRoot);
      const stat = lstatOrNull(path.join(rootDir, normalized));
      if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) {
        violations.push({
          kind: "scan-integrity",
          file: normalized,
          message: `sourceRoot do registry (${entry.id}) nao existe como diretorio real.`,
        });
      }
    }
  }

  // Facades canonicas: ssotPath que so re-exporta o dono real.
  const canonicalFacadeTargets = new Set<string>();
  for (const ssotPath of explicitSsotPaths) {
    const content = contents.get(ssotPath);
    if (content === undefined || !isFacadeFile(content)) continue;
    const lexed = lexSource(content);
    const vars = collectStringVars(lexed);
    for (const { specifier } of extractSpecifiers(lexed, vars)) {
      const resolved = resolveSpecifierToPath(ssotPath, specifier);
      if (!resolved) continue;
      const withExt = CODE_FILE_RE.test(resolved) ? resolved : `${resolved}.ts`;
      if (
        path.posix.basename(withExt).toLowerCase() ===
        path.posix.basename(ssotPath).toLowerCase()
      ) {
        canonicalFacadeTargets.add(withExt);
      }
    }
  }

  const canonicalServiceKeys = new Map<string, string>();
  for (const entry of registry) {
    for (const basename of entry.canonicalServiceBasenames) {
      canonicalServiceKeys.set(canonicalServiceKey(basename), basename);
    }
  }
  const presentBasenames = new Set(
    files.map((file) => path.posix.basename(file).toLowerCase()),
  );
  for (const [key, basename] of canonicalServiceKeys) {
    if (!serviceGroups.has(key) && !presentBasenames.has(basename.toLowerCase())) {
      violations.push({
        kind: "scan-integrity",
        file: basename,
        message: "Service canonico do registry sem nenhum arquivo em src/.",
      });
    }
  }

  for (const [key, groupedFiles] of serviceGroups) {
    if (!canonicalServiceKeys.has(key) || groupedFiles.length <= 1) continue;
    for (const candidate of groupedFiles) {
      if (explicitSsotPaths.has(candidate)) continue;
      if (canonicalFacadeTargets.has(candidate)) continue;
      const siblingWrapper = candidate.replace(
        /\.impl\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/i,
        ".$1",
      );
      if (siblingWrapper !== candidate && groupedFiles.includes(siblingWrapper)) {
        continue;
      }
      if (isFacadeFile(contents.get(candidate) ?? "")) continue;
      violations.push({
        kind: "parallel-service",
        file: candidate,
        message: `Implementacao paralela detectada para service canonico ${canonicalServiceKeys.get(key)}.`,
      });
    }
  }

  for (const [typeBase, groupedFiles] of typeGroups) {
    if (groupedFiles.length <= 1) continue;
    const officialContainers = registry
      .filter((entry) => entry.canonicalTypeBasenames.includes(typeBase))
      .flatMap((entry) => entry.sourceRoots.map((root) => normalize(root)));
    for (const candidate of groupedFiles) {
      const inside = officialContainers.some(
        (root) => candidate === root || candidate.startsWith(`${root}/`),
      );
      if (inside) continue;
      violations.push({
        kind: "duplicate-type",
        file: candidate,
        message: `Arquivo de tipo duplicado para basename canonico ${typeBase}.`,
      });
    }
  }

  return dedupeViolations(violations);
}

function dedupeViolations(violations: Violation[]): Violation[] {
  const seen = new Set<string>();
  return violations.filter((violation) => {
    const key = `${violation.kind}:${violation.file}:${violation.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function printReport(violations: Violation[]): void {
  if (violations.length === 0) {
    console.log("Architecture governance validation passed.");
    return;
  }
  console.error("Architecture governance violations detected:\n");
  const grouped = new Map<ViolationKind, Violation[]>();
  for (const violation of violations) {
    grouped.set(violation.kind, [
      ...(grouped.get(violation.kind) ?? []),
      violation,
    ]);
  }
  for (const [kind, items] of grouped.entries()) {
    console.error(`- ${kind} (${items.length})`);
    for (const item of items.slice(0, 10)) {
      console.error(`  • ${item.file}: ${item.message}`);
    }
    if (items.length > 10) {
      console.error(`  • ... e mais ${items.length - 10}`);
    }
    console.error("");
  }
}

export function main(): void {
  const violations = collectViolations();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(violations, null, 2));
    if (violations.length > 0) process.exit(1);
    return;
  }
  printReport(violations);
  if (violations.length > 0) process.exit(1);
}

const currentModulePath = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === currentModulePath) {
  main();
}
