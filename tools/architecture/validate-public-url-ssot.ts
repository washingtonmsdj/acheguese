#!/usr/bin/env tsx

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Raiz = diretorio do script (arg opcional so para fixture de teste).
// Antes era process.cwd() e o scan casava apenas a grafia exata
// "@/core/public-identity/services/PublicIdentityService" e
// `.from("business_data"|"professional_data")...ilike("slug")` em ate
// 1200 chars: import relativo/com extensao/dinamico, `.from<Row>(...)`,
// `.like`, backtick, element-access, const de tabela e query em etapas
// passavam (verde falso provado; inclusive as consultas fuzzy reais de
// business/professional escapavam por `.like`/generico).
const ROOT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC_ROOT = path.join(ROOT, "src");
const CODE_FILE_RE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

const PUBLIC_IDENTITY_INTERNAL_MODULE =
  "src/core/public-identity/services/PublicIdentityService";
const PUBLIC_IDENTITY_OWNER_ROOT = "src/core/public-identity/";
const FUZZY_SLUG_TABLES = new Set(["business_data", "professional_data"]);

// Unicas consultas fuzzy fora do owner: backing de persistencia dos
// adapters (BusinessIdentityAdapter/ProfessionalIdentityAdapter delegam
// para o servico do dominio). Isencao por arquivo exato + funcao nomeada;
// qualquer outra funcao nesses arquivos reprova, e a existencia das
// funcoes e exigida abaixo para a isencao nao ficar obsoleta em silencio.
const FUZZY_BACKING: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  [
    "src/core/business/services/business.slug-queries.ts",
    new Set(["listCanonicalSlugsByPrefix"]),
  ],
  [
    "src/core/professional/services/professional.queries.ts",
    new Set(["getProfessionalSimilarSlugs"]),
  ],
]);

const BUSINESS_URL_SERVICE =
  "src/core/business/services/BusinessUrlService.ts";
const PROFESSIONAL_URL_SERVICE =
  "src/core/professional/services/ProfessionalUrlService.ts";
const PROFILE_IDENTITY_COMMAND =
  "src/core/profiles/services/profile.identity.commands.ts";
const PROFILE_PUBLIC_URL =
  "src/core/profiles/utils/publicProfileUrl.ts";
const CLASSIFIED_URL_SERVICE =
  "src/core/classifieds/services/ClassifiedUrlService.ts";
const PUBLIC_IDENTITY_SERVICE =
  "src/core/public-identity/services/PublicIdentityService.ts";

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

function isRuntimeCodeFile(relative: string): boolean {
  const segments = relative.split("/");
  const base = segments[segments.length - 1];
  return (
    CODE_FILE_RE.test(base) &&
    !segments.includes("__tests__") &&
    !/\.(test|spec)\.[^.]+$/.test(base)
  );
}

function walk(dir: string, violations: string[]): string[] {
  const files: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    violations.push(
      `${normalize(path.relative(ROOT, dir))}: unreadable directory (${String(error)}).`,
    );
    return files;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relative = normalize(path.relative(ROOT, fullPath));
    if (entry.isSymbolicLink()) {
      violations.push(
        `${relative}: symlink in src/ is not scannable; fail-closed.`,
      );
    } else if (entry.isDirectory()) {
      files.push(...walk(fullPath, violations));
    } else if (entry.isFile() && isRuntimeCodeFile(relative)) {
      files.push(fullPath);
    }
  }
  return files;
}

function readRequired(relative: string, violations: string[]): string {
  const absolute = path.join(ROOT, relative);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(absolute);
  } catch {
    violations.push(`${relative}: required Public URL/slug authority is missing.`);
    return "";
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    violations.push(`${relative}: required Public URL/slug authority is not a regular file.`);
    return "";
  }
  return fs.readFileSync(absolute, "utf8");
}

// Token em comentario nao satisfaz contrato nem conta como autoridade
// paralela: mascara comentarios (scanner TS, strings preservadas).
function maskComments(content: string): string {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    content,
  );
  const chars = content.split("");
  let kind = scanner.scan();
  while (kind !== ts.SyntaxKind.EndOfFileToken) {
    if (
      kind === ts.SyntaxKind.SingleLineCommentTrivia ||
      kind === ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      for (let i = scanner.getTokenStart(); i < scanner.getTokenEnd(); i += 1) {
        if (chars[i] !== "\n") chars[i] = " ";
      }
    }
    kind = scanner.scan();
  }
  return chars.join("");
}

function requireTokens(
  relative: string,
  content: string,
  tokens: readonly string[],
  violations: string[],
): void {
  const code = maskComments(content);
  for (const token of tokens) {
    if (!code.includes(token)) {
      violations.push(`${relative}: required SSOT token missing: ${token}`);
    }
  }
}

function forbidTokens(
  relative: string,
  content: string,
  tokens: readonly string[],
  violations: string[],
): void {
  const code = maskComments(content);
  for (const token of tokens) {
    if (code.includes(token)) {
      violations.push(`${relative}: forbidden parallel URL authority present: ${token}`);
    }
  }
}

// --- AST helpers -----------------------------------------------------------

function staticString(
  node: ts.Node | undefined,
  consts: ReadonlyMap<string, string>,
): string | null {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isTemplateExpression(node)) {
    let out = node.head.text;
    for (const span of node.templateSpans) {
      const value = staticString(span.expression, consts);
      if (value === null) return null;
      out += value + span.literal.text;
    }
    return out;
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = staticString(node.left, consts);
    const right = staticString(node.right, consts);
    return left !== null && right !== null ? left + right : null;
  }
  if (ts.isIdentifier(node)) return consts.get(node.text) ?? null;
  if (ts.isParenthesizedExpression(node)) {
    return staticString(node.expression, consts);
  }
  return null;
}

function methodName(
  call: ts.CallExpression,
  consts: ReadonlyMap<string, string>,
): string | null {
  const expr = call.expression;
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  if (ts.isElementAccessExpression(expr)) {
    return staticString(expr.argumentExpression, consts);
  }
  return null;
}

interface ChainInfo {
  tables: Set<string>;
  hasFrom: boolean;
  hasUnresolvedFrom: boolean;
}

// Tabelas `.from(...)` alcancaveis descendo a cadeia da expressao,
// inclusive via variavel de query montada em etapas.
function chainInfo(
  node: ts.Node,
  consts: ReadonlyMap<string, string>,
  varTables: ReadonlyMap<string, ChainInfo>,
): ChainInfo {
  const info: ChainInfo = {
    tables: new Set(),
    hasFrom: false,
    hasUnresolvedFrom: false,
  };
  const merge = (other: ChainInfo) => {
    for (const table of other.tables) info.tables.add(table);
    info.hasFrom ||= other.hasFrom;
    info.hasUnresolvedFrom ||= other.hasUnresolvedFrom;
  };
  const visit = (current: ts.Node): void => {
    if (ts.isCallExpression(current)) {
      if (methodName(current, consts) === "from") {
        info.hasFrom = true;
        const table = staticString(current.arguments[0], consts);
        if (table === null) info.hasUnresolvedFrom = true;
        else info.tables.add(table);
      }
      visit(current.expression);
    } else if (
      ts.isPropertyAccessExpression(current) ||
      ts.isElementAccessExpression(current)
    ) {
      visit(current.expression);
    } else if (ts.isIdentifier(current)) {
      const known = varTables.get(current.text);
      if (known) merge(known);
    } else if (
      ts.isParenthesizedExpression(current) ||
      ts.isAwaitExpression(current) ||
      ts.isAsExpression(current) ||
      ts.isSatisfiesExpression(current) ||
      ts.isNonNullExpression(current)
    ) {
      visit(current.expression);
    }
  };
  visit(node);
  return info;
}

function resolveSpecifier(specifier: string, relativeFile: string): string | null {
  const clean = specifier.split(/[?#]/, 1)[0];
  let resolved: string;
  if (clean.startsWith("@/")) {
    resolved = `src/${clean.slice(2)}`;
  } else if (clean.startsWith("./") || clean.startsWith("../")) {
    resolved = path.posix.normalize(
      path.posix.join(path.posix.dirname(relativeFile), clean),
    );
  } else if (clean.startsWith("src/")) {
    resolved = clean;
  } else {
    return null;
  }
  resolved = resolved.replace(/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/, "");
  if (resolved.endsWith("/index")) resolved = resolved.slice(0, -"/index".length);
  return resolved;
}

function enclosingFunctionName(
  node: ts.Node,
  parents: ReadonlyMap<ts.Node, ts.Node>,
): string | null {
  let current: ts.Node | undefined = node;
  while (current) {
    const parent: ts.Node | undefined = parents.get(current);
    if (!parent) return null;
    if (ts.isFunctionDeclaration(parent) && parent.name) {
      return parent.name.text;
    }
    if (ts.isMethodDeclaration(parent) && parent.name) {
      return parent.name.getText();
    }
    if (
      ts.isVariableDeclaration(parent) &&
      ts.isIdentifier(parent.name) &&
      parent.initializer &&
      (ts.isArrowFunction(parent.initializer) ||
        ts.isFunctionExpression(parent.initializer))
    ) {
      return parent.name.text;
    }
    current = parent;
  }
  return null;
}

function scanFile(
  relative: string,
  content: string,
  violations: string[],
): void {
  const kind = relative.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : relative.endsWith(".jsx")
      ? ts.ScriptKind.JSX
      : /\.(js|mjs|cjs)$/.test(relative)
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
  const source = ts.createSourceFile(
    relative,
    content,
    ts.ScriptTarget.Latest,
    true,
    kind,
  );
  const parseDiagnostics =
    (source as unknown as { parseDiagnostics?: unknown[] }).parseDiagnostics ??
    [];
  if (parseDiagnostics.length > 0) {
    violations.push(`${relative}: parse error; fail-closed.`);
    return;
  }

  const parents = new Map<ts.Node, ts.Node>();
  const nodes: ts.Node[] = [];
  const collect = (node: ts.Node) => {
    nodes.push(node);
    node.forEachChild((child) => {
      parents.set(child, node);
      collect(child);
    });
  };
  collect(source);

  // Consts de string do arquivo (tabela/metodo/coluna via identificador).
  const consts = new Map<string, string>();
  for (let pass = 0; pass < 3; pass++) {
    for (const node of nodes) {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer
      ) {
        const value = staticString(node.initializer, consts);
        if (value !== null) consts.set(node.name.text, value);
      }
    }
  }

  // Variaveis de query montadas em etapas: q = db.from(t)...; q = q.ilike(...)
  const varTables = new Map<string, ChainInfo>();
  for (let pass = 0; pass < 3; pass++) {
    for (const node of nodes) {
      let name: string | null = null;
      let rhs: ts.Node | undefined;
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer
      ) {
        name = node.name.text;
        rhs = node.initializer;
      } else if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isIdentifier(node.left)
      ) {
        name = node.left.text;
        rhs = node.right;
      }
      if (name && rhs) {
        const info = chainInfo(rhs, consts, varTables);
        if (info.hasFrom) varTables.set(name, info);
      }
    }
  }

  const outsideOwner = !relative.startsWith(PUBLIC_IDENTITY_OWNER_ROOT);

  const checkSpecifier = (specifier: string | null, raw: ts.Node) => {
    if (!outsideOwner) return;
    const isInternal =
      specifier !== null
        ? resolveSpecifier(specifier, relative) ===
          PUBLIC_IDENTITY_INTERNAL_MODULE
        : raw.getText().includes("PublicIdentityService");
    if (isInternal) {
      violations.push(
        `${relative}: consumers outside core/public-identity must import the public facade @/core/public-identity so adapter initialization cannot depend on import order.`,
      );
    }
  };

  for (const node of nodes) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier
    ) {
      checkSpecifier(staticString(node.moduleSpecifier, consts), node.moduleSpecifier);
    } else if (ts.isCallExpression(node)) {
      const isDynamicImport =
        node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire =
        ts.isIdentifier(node.expression) && node.expression.text === "require";
      if ((isDynamicImport || isRequire) && node.arguments[0]) {
        checkSpecifier(staticString(node.arguments[0], consts), node.arguments[0]);
      }

      const method = methodName(node, consts);
      if ((method === "ilike" || method === "like") && outsideOwner) {
        const column = staticString(node.arguments[0], consts);
        if (column === "slug") {
          const backing = FUZZY_BACKING.get(relative);
          const fn = enclosingFunctionName(node, parents);
          const isBacking = backing !== undefined && fn !== null && backing.has(fn);
          if (!isBacking) {
            const receiver = (node.expression as ts.PropertyAccessExpression)
              .expression;
            const info = chainInfo(receiver, consts, varTables);
            const provenOtherTable =
              info.hasFrom &&
              !info.hasUnresolvedFrom &&
              ![...info.tables].some((table) => FUZZY_SLUG_TABLES.has(table));
            if (!provenOtherTable) {
              violations.push(
                `${relative}: fuzzy slug uniqueness lookup is forbidden outside core/public-identity adapters (only the named adapter backing functions may query slug by prefix). Delegate available-identifier generation to PublicIdentityService.generateAvailableIdentifier().`,
              );
            }
          }
        }
      }
    }
  }
}

function main(): void {
  const violations: string[] = [];

  let srcStat: fs.Stats | null = null;
  try {
    srcStat = fs.lstatSync(SRC_ROOT);
  } catch {
    srcStat = null;
  }
  if (!srcStat || !srcStat.isDirectory() || srcStat.isSymbolicLink()) {
    violations.push("src/: required source root is missing or not a directory.");
  }
  const runtimeFiles = srcStat?.isDirectory() ? walk(SRC_ROOT, violations) : [];
  if (runtimeFiles.length === 0) {
    violations.push("src/: no runtime files scanned; fail-closed.");
  }

  for (const filePath of runtimeFiles) {
    const relative = normalize(path.relative(ROOT, filePath));
    let content: string;
    try {
      content = fs.readFileSync(filePath, "utf8");
    } catch (error) {
      violations.push(`${relative}: unreadable file (${String(error)}).`);
      continue;
    }
    scanFile(relative, content, violations);
  }

  const publicIdentity = readRequired(PUBLIC_IDENTITY_SERVICE, violations);
  requireTokens(
    PUBLIC_IDENTITY_SERVICE,
    publicIdentity,
    [
      "static async generateAvailableIdentifier",
      "adapter.identifierExists(baseIdentifier, excludeEntityId)",
      "await adapter.getExistingSimilar(baseIdentifier)",
      "adapter.identifierExists(candidate, excludeEntityId)",
    ],
    violations,
  );

  const businessUrl = readRequired(BUSINESS_URL_SERVICE, violations);
  requireTokens(
    BUSINESS_URL_SERVICE,
    businessUrl,
    [
      "from '@/core/public-identity'",
      "PublicIdentityService.generateAvailableIdentifier({",
      "entityType: 'business'",
      "normalizePublicTerritoryPath(geographic_path)",
      "const BUSINESS_TERRITORY_SEGMENT_COUNT = 3;",
      "function buildCanonicalBusinessUrl(",
      "buildPublicEntityUrl({",
      "const canonical = buildCanonicalBusinessUrl(ctx);",
      "return buildCanonicalBusinessUrl(ctx);",
    ],
    violations,
  );
  forbidTokens(
    BUSINESS_URL_SERVICE,
    businessUrl,
    ["buildBusinessPublicUrlFromTerritory(", "extractTerritorySegments("],
    violations,
  );

  const professionalUrl = readRequired(PROFESSIONAL_URL_SERVICE, violations);
  requireTokens(
    PROFESSIONAL_URL_SERVICE,
    professionalUrl,
    [
      "from '@/core/public-identity'",
      "PublicIdentityService.generateAvailableIdentifier({",
      "entityType: 'professional'",
      "professionalPublicRoutes.detail({ state, city, slug })",
    ],
    violations,
  );

  const profileIdentity = readRequired(PROFILE_IDENTITY_COMMAND, violations);
  requireTokens(
    PROFILE_IDENTITY_COMMAND,
    profileIdentity,
    [
      'from "@/core/public-identity"',
      'PublicIdentityService.canChangeIdentifier({',
      'PublicIdentityService.checkAvailability({',
      'entityType: "profile"',
    ],
    violations,
  );

  const profileUrl = readRequired(PROFILE_PUBLIC_URL, violations);
  requireTokens(
    PROFILE_PUBLIC_URL,
    profileUrl,
    [
      "export function buildPublicProfileUrl(username: string)",
      "return `/u/${username}`;",
      "case 'business':",
      "case 'professional':",
      "return null;",
    ],
    violations,
  );

  const classifiedUrl = readRequired(CLASSIFIED_URL_SERVICE, violations);
  requireTokens(
    CLASSIFIED_URL_SERVICE,
    classifiedUrl,
    [
      "normalizeSafePublicId",
      "static buildShortUrl(publicId: string)",
      "static async resolveByPublicId(publicId: string)",
      "return this.buildShortUrl(publicId);",
    ],
    violations,
  );

  // Isencoes fuzzy nao podem ficar obsoletas: as funcoes backing nomeadas
  // precisam continuar existindo nos arquivos exatos.
  for (const [file, functions] of FUZZY_BACKING) {
    const content = readRequired(file, violations);
    requireTokens(
      file,
      content,
      [...functions].map((fn) => `export async function ${fn}(`),
      violations,
    );
  }

  if (violations.length > 0) {
    console.error("Public URL/slug SSOT violations:\n");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }

  console.log(
    `Public URL/slug SSOT valid (${runtimeFiles.length} runtime files scanned): public-identity owns stable identifier policy and uniqueness; profile, business, professional and classifieds keep explicit domain URL builders with their existing identity semantics.`,
  );
}

main();
