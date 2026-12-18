#!/usr/bin/env tsx

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// A raiz e ancorada na localizacao do validador (tools/architecture/../../),
// nunca no cwd: rodar de outro diretorio nao pode validar outra arvore nem
// passar verde por nao encontrar nada.
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const MODULES_README_PATH = "src/modules/README.md";
const DOCUMENTATION_ENTRY_PATH = "docs/README.md";
const CORE_LAYER_SSOT_PATH = "docs/03-architecture/CORE_LAYER_SSOT.md";
const COMMUNITY_FIRST_ARCHITECTURE_DOC_PATH =
  "docs/03-architecture/COMMUNITY_FIRST_ARCHITECTURE_SSOT.md";
const ARCHITECTURE_REGISTRY_PATH =
  "tools/architecture/architecture-registry.ts";
const VERTICAL_CONFIG_PATH = "src/core/verticals/config.ts";
const COMMUNITY_EXPERIENCE_REPOSITORY_PATH =
  "src/core/community-experience/repositories/CommunityExperienceRepository.ts";
const COMMUNITY_MEMBERSHIP_REPOSITORY_PATH =
  "src/core/community-experience/repositories/CommunityMembershipRepository.ts";
const COMMUNITY_ENTITY_LINK_REPOSITORY_PATH =
  "src/core/community-experience/repositories/CommunityEntityLinkRepository.ts";
const APP_LAZY_IMPORTS_PATH = "src/app/routes/activeLazyImports.ts";
const APP_LAYOUT_ROUTES_PATH = "src/app/routes/sections/AppLayoutRoutes.tsx";
const APP_LAYOUT_ROUTE_REGISTRY_PATH =
  "src/app/routes/sections/AppLayoutRouteRegistry.tsx";

const CANONICAL_MODULES = [
  "admin",
  "ai",
  "billing",
  "business",
  "central",
  "classifieds",
  "community-events",
  "community-feed",
  "community-groups",
  "community-issues",
  "community-lost-found",
  "community-recommendations",
  "communication-territorial",
  "gamification",
  "guide",
  "mobility",
  "messaging",
  "professionals",
  "profile",
  "work-opportunities",
] as const;

const LEGACY_FORBIDDEN_MODULE_ROOTS = [
  "admin-identidade",
  "admin-motoristas",
  "analytics",
  "community",
  "community-alerts",
  "dashboard",
  "delivery",
  "empresa",
  "empresas-landing",
  "gastronomy",
  "jobs",
  "notifications",
  "onboarding",
  "promotions",
  "services",
  "vagas",
  "verification",
] as const;

const LEGACY_FORBIDDEN_CORE_ROOTS = [
  "admin-identidade",
  "admin-motoristas",
  "community-alerts",
  "civic",
  "events",
  "gastronomy",
  "lostfound",
  "profile",
  "supabase",
  "promotions",
  "services",
  "tourist-points",
  "vagas",
] as const;

const REQUIRED_NESTED_PATHS = [
  "src/modules/business/company",
  "src/modules/business/education",
  "src/modules/business/gastronomy",
  "src/modules/business/promotions",
  "src/modules/community-events",
  "src/modules/community-feed",
  "src/modules/community-groups",
  "src/modules/community-issues",
  "src/modules/community-lost-found",
  "src/modules/community-recommendations",
  "src/modules/mobility/delivery",
  "src/modules/classifieds/jobs",
  "src/modules/professionals/services",
  "src/app/features/business-landing",
  "src/app/features/onboarding",
] as const;

// Raizes legadas proibidas como referencia em qualquer grafia
// (src/modules/<raiz>, @/modules/<raiz>, src\\modules\\<raiz> ou import
// relativo resolvido). A fronteira (?![A-Za-z0-9_-]) permite incluir
// "community" sem flagrar os canonicos community-feed/groups/etc.
const LEGACY_REFERENCE_MODULE_ROOTS = [
  ...LEGACY_FORBIDDEN_MODULE_ROOTS,
  "landing",
] as const;

const COMMUNITY_FIRST_DOC_MARKERS = [
  "**Comunidade Local**",
  "`locations`",
  "`territorial_groups`",
  "`territory_communities`",
  "`community_memberships`",
  "`community_entity_links`",
  "`src/core/community-experience`",
  "`docs/10-archive/plans/COMMUNITY_FIRST_ARCHITECTURE_PLAN.md`",
] as const;

const COMMUNITY_EXPERIENCE_TABLES = new Set([
  "territory_communities",
  "community_memberships",
  "community_entity_links",
]);
const COMMUNITY_EXPERIENCE_TABLE_SSOT_PATHS = new Set([
  COMMUNITY_EXPERIENCE_REPOSITORY_PATH,
  COMMUNITY_MEMBERSHIP_REPOSITORY_PATH,
  COMMUNITY_ENTITY_LINK_REPOSITORY_PATH,
]);
const FAVORITES_SERVICES_BARREL_PATH = "src/core/favorites/services";
const APP_LAYOUT_ROUTE_REGISTRY_MARKERS = [
  "APP_LAYOUT_TERRITORIAL_DOMAIN_ROUTES",
  "renderAppLayoutRouteDescriptors",
] as const;
const APP_LAYOUT_EXTRACTED_ROUTE_COMPONENTS = [
  "<P.TerritorialCategoryBusinessPage />",
  "<P.TerritorialMapPage />",
] as const;
const ACTIVE_APP_ROUTE_FORBIDDEN_MARKERS = [
  "DIRECT_PAUSED_ROUTES",
  "LaunchPausedPage",
  "launchElement(",
  "CommunityTerritoryRoutes",
  "mobilityRoutes",
  "gastronomyPublicRoutes",
  "professionalPublicRoutes",
  "touristPointPublicRoutes",
  '"../lazyImports"',
] as const;
const ACTIVE_APP_LAZY_FORBIDDEN_MARKERS = [
  "createLaunchPausedRoute",
  "LaunchPausedPage",
  "@/modules/business/gastronomy",
  "@/modules/professionals",
  "@/modules/classifieds",
  "@/modules/community-",
  "@/modules/business/education",
  "@/core/mobility",
] as const;
const COMMUNITY_MODULE_EMPTY_FACADE_PATHS = [
  "src/modules/community-feed/index.ts",
  "src/modules/community-feed/pages/ComunidadePage.tsx",
  "src/modules/community-feed/pages/NovoPostPage.tsx",
  "src/modules/community-feed/components/composer/CreatePostModal.tsx",
  "src/modules/community-feed/components/composer/UnifiedComposer.tsx",
  "src/modules/community-feed/hooks/composer/useCreatePostForm.ts",
  "src/modules/community-groups/index.ts",
  "src/modules/community-groups/pages/GruposPage.tsx",
  "src/modules/community-groups/pages/GrupoDetailPage.tsx",
  "src/modules/community-recommendations/index.ts",
  "src/modules/community-recommendations/pages/RecomendacoesPage.tsx",
  "src/modules/community-recommendations/pages/NovaRecomendacaoPage.tsx",
  "src/modules/community-recommendations/pages/RecomendacaoDetailPage.tsx",
  "src/modules/community-lost-found/index.ts",
  "src/modules/community-lost-found/pages/AchadosPerdidosPage.tsx",
  "src/modules/community-lost-found/pages/NovoAchadoPerdidoPage.tsx",
  "src/modules/community-lost-found/pages/AchadoPerdidoDetailPage.tsx",
] as const;
const COMMUNITY_MODULE_EMPTY_FACADE_IMPORTS = [
  "@/modules/community-feed/pages/ComunidadePage",
  "@/modules/community-feed/pages/NovoPostPage",
  "@/modules/community-feed/components/composer/CreatePostModal",
  "@/modules/community-feed/components/composer/UnifiedComposer",
  "@/modules/community-feed/hooks/composer/useCreatePostForm",
  "@/modules/community-groups/pages/GruposPage",
  "@/modules/community-groups/pages/GrupoDetailPage",
  "@/modules/community-recommendations/pages/RecomendacoesPage",
  "@/modules/community-recommendations/pages/NovaRecomendacaoPage",
  "@/modules/community-recommendations/pages/RecomendacaoDetailPage",
  "@/modules/community-lost-found/pages/AchadosPerdidosPage",
  "@/modules/community-lost-found/pages/NovoAchadoPerdidoPage",
  "@/modules/community-lost-found/pages/AchadoPerdidoDetailPage",
] as const;
const ACTIVE_COMMUNITY_DOCS_WITHOUT_LEGACY_AGGREGATOR = [
  DOCUMENTATION_ENTRY_PATH,
  CORE_LAYER_SSOT_PATH,
  COMMUNITY_FIRST_ARCHITECTURE_DOC_PATH,
] as const;
const ACTIVE_COMMUNITY_DOC_FORBIDDEN_MARKERS = [
  "src/modules/community/README.md",
  "src/modules/community/issues",
  "src/modules/community/events",
  "src/modules/community/lostfound",
  "migrar para `src/modules/community`",
  "-> `src/modules/community`",
] as const;
const DOCUMENTATION_ENTRY_REQUIRED_MARKERS = [
  "**Porta de entrada única.**",
  "./architecture/SSOT_REGISTRY.md",
  "./03-architecture/COMMUNITY_FIRST_ARCHITECTURE_SSOT.md",
  "./03-architecture/CORE_LAYER_SSOT.md",
  "./10-archive/",
] as const;

function pathExists(rootDir: string, relativePath: string): boolean {
  return fs.existsSync(path.join(rootDir, relativePath));
}

function readText(rootDir: string, relativePath: string): string | null {
  const fullPath = path.join(rootDir, relativePath);
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  return fs.readFileSync(fullPath, "utf8");
}

function extractVerticalKeysFromConfig(rootDir: string): string[] {
  const content = readText(rootDir, VERTICAL_CONFIG_PATH);
  if (!content) {
    return [];
  }

  const match = content.match(
    /export\s+const\s+VERTICAL_KEYS[^=]*=\s*\[([^\]]*)\]/m,
  );
  if (!match) {
    return [];
  }

  return Array.from(match[1].matchAll(/["']([^"']+)["']/g)).map(
    (item) => item[1],
  );
}

interface RootEntries {
  directories: string[];
  files: string[];
  errors: string[];
}

// Symlink para diretorio conta como diretorio (Dirent.isDirectory() e falso
// para symlink e escondia uma raiz legada linkada); symlink quebrado ou
// entrada nao-regular e erro, nunca silencio.
function listRootEntries(rootDir: string, relativeDir: string): RootEntries {
  const full = path.join(rootDir, relativeDir);
  const entries: RootEntries = { directories: [], files: [], errors: [] };
  if (!fs.existsSync(full)) {
    entries.errors.push(`Diretorio obrigatorio ausente: ${relativeDir}`);
    return entries;
  }
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const fullPath = path.join(full, entry.name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      entries.errors.push(
        `Entrada ilegivel ou symlink quebrado em ${relativeDir}: "${entry.name}"`,
      );
      continue;
    }
    if (stat.isDirectory()) {
      entries.directories.push(entry.name);
    } else if (stat.isFile()) {
      entries.files.push(entry.name);
    } else {
      entries.errors.push(
        `Entrada nao-regular em ${relativeDir}: "${entry.name}"`,
      );
    }
  }
  entries.directories.sort();
  entries.files.sort();
  return entries;
}

function toSet(values: readonly string[]): Set<string> {
  return new Set(values);
}

interface WalkResult {
  files: string[];
  errors: string[];
}

// Segue symlink de diretorio (com protecao de ciclo por realpath): arquivo
// atras de symlink nao pode escapar da varredura. Symlink quebrado ou
// entrada nao-regular vira erro nomeado em vez de crash ou silencio.
function walkFiles(rootDir: string, relativeDir: string): WalkResult {
  const fullDir = path.join(rootDir, relativeDir);
  const result: WalkResult = { files: [], errors: [] };
  if (!fs.existsSync(fullDir)) {
    result.errors.push(`Diretorio obrigatorio ausente: ${relativeDir}`);
    return result;
  }

  // Protecao de ciclo por ancestrais, nao dedupe global: o mesmo diretorio
  // alcancado por symlink e pelo caminho real precisa ser varrido nos dois
  // caminhos logicos (a classificacao depende do caminho), so um ciclo
  // (realpath ja ancestral de si mesmo) e cortado.
  const stack: { dir: string; ancestorRealDirs: Set<string> }[] = [
    { dir: fullDir, ancestorRealDirs: new Set() },
  ];

  while (stack.length > 0) {
    const { dir: current, ancestorRealDirs } = stack.pop()!;
    let realCurrent: string;
    try {
      realCurrent = fs.realpathSync(current);
    } catch {
      result.errors.push(
        `Diretorio ilegivel na varredura: ${normalize(path.relative(rootDir, current))}`,
      );
      continue;
    }
    if (ancestorRealDirs.has(realCurrent)) {
      result.errors.push(
        `Ciclo de symlink na varredura: ${normalize(path.relative(rootDir, current))}`,
      );
      continue;
    }
    const childAncestors = new Set(ancestorRealDirs);
    childAncestors.add(realCurrent);

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      result.errors.push(
        `Diretorio ilegivel na varredura: ${normalize(path.relative(rootDir, current))}`,
      );
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        result.errors.push(
          `Entrada ilegivel ou symlink quebrado na varredura: ${normalize(path.relative(rootDir, fullPath))}`,
        );
        continue;
      }
      if (stat.isDirectory()) {
        stack.push({ dir: fullPath, ancestorRealDirs: childAncestors });
      } else if (stat.isFile()) {
        result.files.push(fullPath);
      } else {
        result.errors.push(
          `Entrada nao-regular na varredura: ${normalize(path.relative(rootDir, fullPath))}`,
        );
      }
    }
  }

  return result;
}

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

function isTestFile(relativePath: string): boolean {
  return (
    relativePath.includes("/__tests__/") ||
    /\.(?:spec|test)\.[cm]?[tj]sx?$/.test(relativePath)
  );
}

// ---------------------------------------------------------------------------
// Detectores de dependencia por especificador resolvido.
//
// Os regexes anteriores so viam a grafia exata `from "@/modules/...`:
// escapavam side-effect (`import "@/modules/x"`), dinamico
// (`import("@/modules/x")`, inclusive template e concatenacao), require,
// import-equals, relativo (`../../modules/x`), `from"..."` sem espaco,
// comentario entre from e a string e a raiz `@/modules` sem barra final.
// Aqui extraimos todo especificador de modulo (comentarios mascarados, para
// exemplo comentado nao virar falso positivo) e resolvemos alias @/ e
// relativos contra o arquivo importador antes de classificar.
// ---------------------------------------------------------------------------

function maskComments(source: string): string {
  let out = "";
  let i = 0;
  const n = source.length;
  let state: "code" | "single" | "double" | "template" | "line" | "block" =
    "code";
  while (i < n) {
    const c = source[i];
    const next = source[i + 1] ?? "";
    if (state === "code") {
      if (c === "/" && next === "/") {
        state = "line";
        out += "  ";
        i += 2;
        continue;
      }
      if (c === "/" && next === "*") {
        state = "block";
        out += "  ";
        i += 2;
        continue;
      }
      if (c === "'") state = "single";
      else if (c === '"') state = "double";
      else if (c === "`") state = "template";
      out += c;
      i += 1;
      continue;
    }
    if (state === "line") {
      if (c === "\n") {
        state = "code";
        out += c;
      } else {
        out += " ";
      }
      i += 1;
      continue;
    }
    if (state === "block") {
      if (c === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
        continue;
      }
      out += c === "\n" ? c : " ";
      i += 1;
      continue;
    }
    out += c;
    if (c === "\\") {
      if (i + 1 < n) {
        out += next;
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }
    if (
      (state === "single" && c === "'") ||
      (state === "double" && c === '"') ||
      (state === "template" && c === "`")
    ) {
      state = "code";
    } else if (state !== "template" && c === "\n") {
      state = "code";
    }
    i += 1;
  }
  return out;
}

// Avalia expressao formada so por literais de string concatenados com `+`
// ("@/mod" + "ules/x"). Template com interpolacao devolve o prefixo literal
// antes de ${...} (suficiente para classificar "@/modules/${x}"); qualquer
// outra expressao (variavel, chamada) devolve null.
function evaluateLiteralExpression(expression: string): string | null {
  const trimmed = expression.trim();
  const segmentRe = /(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g;
  const segments: string[] = [];
  for (const match of trimmed.matchAll(segmentRe)) {
    segments.push(match[2]);
  }
  if (segments.length === 0) {
    return null;
  }
  const skeleton = trimmed.replace(segmentRe, "").replace(/\s+/g, "");
  if (skeleton !== "+".repeat(segments.length - 1)) {
    return null;
  }
  const joined = segments.join("");
  const interpolationIndex = joined.indexOf("${");
  return interpolationIndex === -1
    ? joined
    : joined.slice(0, interpolationIndex);
}

export function extractModuleSpecifiers(source: string): string[] {
  const masked = maskComments(source);
  const specifiers: string[] = [];

  // Estatico: import/export ... from "..." (inclui export * as ns, type,
  // identificador quotado e comentario mascarado entre from e a string).
  const staticFromRe =
    /\b(?:import|export)\b(?:[^;'"]|"[^"]*"|'[^']*')*?\bfrom\s*(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g;
  for (const match of masked.matchAll(staticFromRe)) {
    specifiers.push(match[2]);
  }

  // Side-effect: import "...";
  const sideEffectRe = /\bimport\s*(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g;
  for (const match of masked.matchAll(sideEffectRe)) {
    specifiers.push(match[2]);
  }

  // Dinamico, require e import-equals: import(...), require(...).
  const callRe = /\b(?:import|require)\s*\(([^()]*)\)/g;
  for (const match of masked.matchAll(callRe)) {
    const value = evaluateLiteralExpression(match[1]);
    if (value !== null) {
      specifiers.push(value);
    }
  }

  return specifiers;
}

function normalizePosixPath(posixPath: string): string {
  const segments: string[] = [];
  for (const segment of posixPath.split("/")) {
    if (segment === "" || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (segments.length > 0 && segments[segments.length - 1] !== "..") {
        segments.pop();
      } else {
        segments.push("..");
      }
      continue;
    }
    segments.push(segment);
  }
  return segments.join("/");
}

// Resolve alias @/ e relativos para caminho do repo (sem extensao e sem
// /index final). Especificador bare (pacote) devolve null.
export function resolveSpecifierToRepoPath(
  specifier: string,
  fromRelativePath: string,
): string | null {
  const spec = specifier.trim().replace(/\\/g, "/").split(/[?#]/)[0];
  let resolved: string;
  if (spec.startsWith("@/")) {
    resolved = `src/${spec.slice(2)}`;
  } else if (
    spec === "." ||
    spec === ".." ||
    spec.startsWith("./") ||
    spec.startsWith("../")
  ) {
    const fromDir = fromRelativePath.split("/").slice(0, -1).join("/");
    resolved = `${fromDir}/${spec}`;
  } else if (spec.startsWith("/src/")) {
    resolved = spec.slice(1);
  } else {
    return null;
  }
  return normalizePosixPath(resolved)
    .replace(/\.[cm]?[tj]sx?$/, "")
    .replace(/\/index$/, "");
}

function resolvedSpecifiers(
  source: string,
  fromRelativePath: string,
): string[] {
  const resolved: string[] = [];
  for (const specifier of extractModuleSpecifiers(source)) {
    const repoPath = resolveSpecifierToRepoPath(specifier, fromRelativePath);
    if (repoPath !== null) {
      resolved.push(repoPath);
    }
  }
  return resolved;
}

export function hasCoreToModuleDependency(
  source: string,
  fromRelativePath: string,
): boolean {
  return resolvedSpecifiers(source, fromRelativePath).some(
    (repoPath) =>
      repoPath === "src/modules" || repoPath.startsWith("src/modules/"),
  );
}

export function hasFavoritesServicesBarrelImport(
  source: string,
  fromRelativePath: string,
): boolean {
  return resolvedSpecifiers(source, fromRelativePath).some(
    (repoPath) => repoPath === FAVORITES_SERVICES_BARREL_PATH,
  );
}

// Acesso direto as tabelas de Comunidade Local: .from("...") em qualquer
// grafia (backtick, espaco/comentario antes do parenteses, generico
// .from<T>(...), concatenacao, schema public. e bracket supabase["from"]).
export function hasCommunityExperienceTableAccess(source: string): boolean {
  const masked = maskComments(source);
  const fromCallRe =
    /(?:\.from\s*(?:<[\s\S]*?>)?|\[\s*(["'`])from\1\s*\])\s*\(([^()]*)\)/g;
  for (const match of masked.matchAll(fromCallRe)) {
    const value = evaluateLiteralExpression(match[2]);
    if (value === null) {
      continue;
    }
    const table = value.trim().replace(/^public\./, "");
    if (COMMUNITY_EXPERIENCE_TABLES.has(table)) {
      return true;
    }
  }
  return false;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Referencia legada em texto (string/comentario) em qualquer grafia de
// caminho, com fronteira para nao flagrar canonicos com prefixo igual.
export function findLegacyModuleReferences(source: string): string[] {
  const found: string[] = [];
  for (const root of LEGACY_REFERENCE_MODULE_ROOTS) {
    const referenceRe = new RegExp(
      `(?:src[/\\\\]modules[/\\\\]|@/modules/)${escapeRegExp(root)}(?![A-Za-z0-9_-])`,
    );
    if (referenceRe.test(source)) {
      found.push(root);
    }
  }
  return found;
}

function legacyRootsFromResolved(resolved: string[]): string[] {
  const found = new Set<string>();
  for (const repoPath of resolved) {
    for (const root of LEGACY_REFERENCE_MODULE_ROOTS) {
      if (
        repoPath === `src/modules/${root}` ||
        repoPath.startsWith(`src/modules/${root}/`)
      ) {
        found.add(root);
      }
    }
  }
  return [...found];
}

// Raiz legada alcancada por import resolvido (cobre relativo, que o scan de
// texto nao ve).
export function findLegacyModuleImports(
  source: string,
  fromRelativePath: string,
): string[] {
  return legacyRootsFromResolved(resolvedSpecifiers(source, fromRelativePath));
}

export function collectTaxonomyViolations(
  rootDir: string = REPO_ROOT,
): string[] {
  const violations: string[] = [];
  const walkErrors = new Set<string>();

  const moduleEntries = listRootEntries(rootDir, "src/modules");
  for (const error of moduleEntries.errors) walkErrors.add(error);
  const moduleRoots = moduleEntries.directories;
  const moduleRootSet = toSet(moduleRoots);
  const canonicalModuleSet = toSet(CANONICAL_MODULES);

  for (const root of moduleRoots) {
    if (!canonicalModuleSet.has(root)) {
      violations.push(
        `Modulo de topo fora do SSOT em src/modules: "${root}". Permitidos: ${CANONICAL_MODULES.join(", ")}`,
      );
    }
  }

  for (const required of CANONICAL_MODULES) {
    if (!moduleRootSet.has(required)) {
      violations.push(`Modulo canonico ausente em src/modules: "${required}"`);
    }
  }

  for (const legacyRoot of LEGACY_FORBIDDEN_MODULE_ROOTS) {
    if (moduleRootSet.has(legacyRoot)) {
      violations.push(
        `Alias/pasta legada proibida ainda presente em src/modules: "${legacyRoot}"`,
      );
    }
  }

  for (const fileName of moduleEntries.files) {
    const stem = fileName.replace(/\.[cm]?[tj]sx?$/, "");
    if ((LEGACY_REFERENCE_MODULE_ROOTS as readonly string[]).includes(stem)) {
      violations.push(
        `Alias/arquivo legado proibido ainda presente em src/modules: "${fileName}"`,
      );
    }
  }

  const coreEntries = listRootEntries(rootDir, "src/core");
  for (const error of coreEntries.errors) walkErrors.add(error);
  const coreRoots = coreEntries.directories;
  const coreRootSet = toSet(coreRoots);
  for (const legacyCoreRoot of LEGACY_FORBIDDEN_CORE_ROOTS) {
    if (coreRootSet.has(legacyCoreRoot)) {
      violations.push(
        `Pasta legada proibida ainda presente em src/core: "${legacyCoreRoot}"`,
      );
    }
  }
  for (const fileName of coreEntries.files) {
    const stem = fileName.replace(/\.[cm]?[tj]sx?$/, "");
    if ((LEGACY_FORBIDDEN_CORE_ROOTS as readonly string[]).includes(stem)) {
      violations.push(
        `Arquivo legado proibido ainda presente em src/core: "${fileName}"`,
      );
    }
  }

  for (const requiredPath of REQUIRED_NESTED_PATHS) {
    if (!pathExists(rootDir, requiredPath)) {
      violations.push(
        `Path obrigatorio ausente para taxonomia oficial: ${requiredPath}`,
      );
    }
  }

  const modulesWalk = walkFiles(rootDir, "src/modules");
  for (const error of modulesWalk.errors) walkErrors.add(error);
  const emptyModuleIndexes = modulesWalk.files
    .map((filePath) => normalize(path.relative(rootDir, filePath)))
    .filter((relative) => /\/index\.[cm]?[tj]sx?$/.test(relative))
    .filter((relative) => {
      const source = readText(rootDir, relative);
      if (source === null) return false;
      const executable = maskComments(source).trim();
      // Vazio, "export{}" sem espaco/semicolon e repeticoes sao a mesma
      // facade vazia; a grafia exata "export {};" nao pode ser a unica vista.
      return (
        executable === "" || /^(?:export\s*\{\s*\}\s*;?\s*)+$/.test(executable)
      );
    });

  for (const emptyIndex of emptyModuleIndexes) {
    violations.push(
      `Facade vazia de modulo proibida: ${emptyIndex}. Remova o arquivo ou exponha um contrato publico real; caminhos de pagina/subdominio devem ser importados explicitamente.`,
    );
  }

  const modulesReadme = readText(rootDir, MODULES_README_PATH);
  if (!modulesReadme) {
    violations.push(
      `Documento de taxonomia de modulos ausente: ${MODULES_README_PATH}`,
    );
  } else {
    for (const moduleName of CANONICAL_MODULES) {
      if (!modulesReadme.includes(`- \`${moduleName}\``)) {
        violations.push(
          `Modulo canonico ausente em ${MODULES_README_PATH}: "${moduleName}"`,
        );
      }
    }

    if (modulesReadme.includes("- `community`\n")) {
      violations.push(
        `${MODULES_README_PATH} nao pode listar "community" como modulo canonico; use community-* explicitos.`,
      );
    }

    if (!modulesReadme.includes("`src/core/community-experience`")) {
      violations.push(
        `${MODULES_README_PATH} deve declarar src/core/community-experience como owner da Comunidade Local.`,
      );
    }
  }

  const communityFirstDoc = readText(
    rootDir,
    COMMUNITY_FIRST_ARCHITECTURE_DOC_PATH,
  );
  if (!communityFirstDoc) {
    violations.push(
      `Contrato Community First ausente: ${COMMUNITY_FIRST_ARCHITECTURE_DOC_PATH}`,
    );
  } else {
    for (const marker of COMMUNITY_FIRST_DOC_MARKERS) {
      if (!communityFirstDoc.includes(marker)) {
        violations.push(
          `Contrato Community First sem marcador obrigatorio "${marker}" em ${COMMUNITY_FIRST_ARCHITECTURE_DOC_PATH}`,
        );
      }
    }
  }

  const appLayoutRoutes = readText(rootDir, APP_LAYOUT_ROUTES_PATH);
  if (!appLayoutRoutes) {
    violations.push(
      `Shell de rotas da aplicacao ausente: ${APP_LAYOUT_ROUTES_PATH}`,
    );
  } else {
    for (const forbiddenMarker of ACTIVE_APP_ROUTE_FORBIDDEN_MARKERS) {
      if (appLayoutRoutes.includes(forbiddenMarker)) {
        violations.push(
          `${APP_LAYOUT_ROUTES_PATH} nao pode carregar fallback/inventario/owner pos-MVP no runtime ativo: ${forbiddenMarker}`,
        );
      }
    }

    for (const marker of APP_LAYOUT_ROUTE_REGISTRY_MARKERS) {
      if (!appLayoutRoutes.includes(marker)) {
        violations.push(
          `${APP_LAYOUT_ROUTES_PATH} deve consumir ${marker} em vez de re-declarar rotas territoriais extraidas.`,
        );
      }
    }

    for (const component of APP_LAYOUT_EXTRACTED_ROUTE_COMPONENTS) {
      if (appLayoutRoutes.includes(component)) {
        violations.push(
          `${APP_LAYOUT_ROUTES_PATH} nao deve declarar ${component} diretamente; use ${APP_LAYOUT_ROUTE_REGISTRY_PATH}.`,
        );
      }
    }
  }

  const appLayoutRouteRegistry = readText(
    rootDir,
    APP_LAYOUT_ROUTE_REGISTRY_PATH,
  );
  if (!appLayoutRouteRegistry) {
    violations.push(
      `Registry declarativo de rotas ausente: ${APP_LAYOUT_ROUTE_REGISTRY_PATH}`,
    );
  } else {
    for (const component of APP_LAYOUT_EXTRACTED_ROUTE_COMPONENTS) {
      if (!appLayoutRouteRegistry.includes(component)) {
        violations.push(
          `${APP_LAYOUT_ROUTE_REGISTRY_PATH} deve manter ${component} como rota territorial declarativa extraida.`,
        );
      }
    }
  }

  const lazyImports = readText(rootDir, APP_LAZY_IMPORTS_PATH);
  if (!lazyImports) {
    violations.push(
      `Registry de lazy imports ausente: ${APP_LAZY_IMPORTS_PATH}`,
    );
  } else {
    for (const forbiddenMarker of ACTIVE_APP_LAZY_FORBIDDEN_MARKERS) {
      if (lazyImports.includes(forbiddenMarker)) {
        violations.push(
          `${APP_LAZY_IMPORTS_PATH} nao pode carregar owner pos-MVP/fallback no grafo ativo: ${forbiddenMarker}`,
        );
      }
    }

    for (const forbiddenImport of COMMUNITY_MODULE_EMPTY_FACADE_IMPORTS) {
      if (lazyImports.includes(forbiddenImport)) {
        violations.push(
          `${APP_LAZY_IMPORTS_PATH} nao deve carregar recurso comunitario por facade vazia de src/modules (${forbiddenImport}). Use o owner canonico em src/core/community-*`,
        );
      }
    }
  }

  for (const compatPath of COMMUNITY_MODULE_EMPTY_FACADE_PATHS) {
    if (pathExists(rootDir, compatPath)) {
      violations.push(
        `Facade vazia comunitaria proibida: ${compatPath}. Rotas e testes devem apontar para owners canonicos explicitos, e modules deve manter apenas boundary de produto quando houver implementacao real.`,
      );
    }
  }

  for (const activeDocPath of ACTIVE_COMMUNITY_DOCS_WITHOUT_LEGACY_AGGREGATOR) {
    const content = readText(rootDir, activeDocPath);
    if (!content) {
      violations.push(`Documento ativo ausente: ${activeDocPath}`);
      continue;
    }

    for (const marker of ACTIVE_COMMUNITY_DOC_FORBIDDEN_MARKERS) {
      if (content.includes(marker)) {
        violations.push(
          `${activeDocPath} nao deve apontar "${marker}" como destino atual; use Community First com src/core/community-* e src/modules/community-* explicitos.`,
        );
      }
    }
  }

  const documentationEntry = readText(rootDir, DOCUMENTATION_ENTRY_PATH);
  if (!documentationEntry) {
    violations.push(
      `Porta documental canonica ausente: ${DOCUMENTATION_ENTRY_PATH}`,
    );
  } else {
    const normalizedDocumentationEntry = documentationEntry.replace(
      /[\t ]+/g,
      " ",
    );
    for (const marker of DOCUMENTATION_ENTRY_REQUIRED_MARKERS) {
      if (!normalizedDocumentationEntry.includes(marker)) {
        violations.push(
          `${DOCUMENTATION_ENTRY_PATH} fora de sincronia com a taxonomia documental vigente; falta marcador "${marker}".`,
        );
      }
    }
  }

  const architectureRegistry = readText(rootDir, ARCHITECTURE_REGISTRY_PATH);
  if (!architectureRegistry) {
    violations.push(
      `Architecture registry ausente: ${ARCHITECTURE_REGISTRY_PATH}`,
    );
  } else {
    if (!architectureRegistry.includes('id: "community-experience"')) {
      violations.push(
        `${ARCHITECTURE_REGISTRY_PATH} deve registrar community-experience como dominio arquitetural.`,
      );
    }
    if (!architectureRegistry.includes(COMMUNITY_FIRST_ARCHITECTURE_DOC_PATH)) {
      violations.push(
        `${ARCHITECTURE_REGISTRY_PATH} deve apontar para ${COMMUNITY_FIRST_ARCHITECTURE_DOC_PATH}.`,
      );
    }
  }

  const verticalKeys = extractVerticalKeysFromConfig(rootDir);
  if (verticalKeys.length === 0) {
    violations.push(
      `Nao foi possivel ler VERTICAL_KEYS em ${VERTICAL_CONFIG_PATH}`,
    );
  }

  const verticalDocs = [
    [MODULES_README_PATH, modulesReadme],
    [COMMUNITY_FIRST_ARCHITECTURE_DOC_PATH, communityFirstDoc],
  ] as const;

  for (const verticalKey of verticalKeys) {
    for (const [docPath, content] of verticalDocs) {
      if (content && !content.includes(`\`${verticalKey}\``)) {
        violations.push(
          `${docPath} esta fora de sincronia com ${VERTICAL_CONFIG_PATH}: falta vertical "${verticalKey}".`,
        );
      }
    }
  }

  const srcWalk = walkFiles(rootDir, "src");
  for (const error of srcWalk.errors) walkErrors.add(error);
  const scannedSourceFiles = srcWalk.files.filter((filePath) =>
    /\.[cm]?[tj]sx?$/.test(normalize(filePath)),
  );
  if (scannedSourceFiles.length === 0) {
    violations.push("Varredura de src/ vazia: nenhum arquivo fonte escaneado.");
  }

  for (const filePath of scannedSourceFiles) {
    const relative = normalize(path.relative(rootDir, filePath));
    const content = fs.readFileSync(filePath, "utf8");
    const resolved = resolvedSpecifiers(content, relative);
    if (
      relative.startsWith("src/core/") &&
      !isTestFile(relative) &&
      resolved.some(
        (repoPath) =>
          repoPath === "src/modules" || repoPath.startsWith("src/modules/"),
      )
    ) {
      violations.push(
        `Dependencia invertida detectada em ${relative}: src/core nao deve importar ou reexportar src/modules. Mova o owner para core real ou importe o modulo diretamente no consumidor.`,
      );
    }

    if (
      relative.startsWith("src/") &&
      !isTestFile(relative) &&
      !COMMUNITY_EXPERIENCE_TABLE_SSOT_PATHS.has(relative) &&
      hasCommunityExperienceTableAccess(content)
    ) {
      violations.push(
        `Acesso direto a tabela de Comunidade Local fora do SSOT em ${relative}. Use repositorios canonicos em src/core/community-experience/repositories/.`,
      );
    }

    if (
      relative.startsWith("src/") &&
      !isTestFile(relative) &&
      resolved.includes(FAVORITES_SERVICES_BARREL_PATH)
    ) {
      violations.push(
        `Import runtime do barrel de favoritos detectado em ${relative}. Use src/core/favorites/services/favorites.queries ou favorites.mutations para evitar ciclo de chunks.`,
      );
    }

    const legacyRoots = new Set([
      ...findLegacyModuleReferences(content),
      ...legacyRootsFromResolved(resolved),
    ]);
    for (const legacyRoot of legacyRoots) {
      violations.push(
        `Referencia legada detectada em ${relative}: "src/modules/${legacyRoot}"`,
      );
    }
  }

  for (const error of walkErrors) {
    violations.push(error);
  }

  return violations;
}

function main() {
  const violations = collectTaxonomyViolations();
  if (violations.length > 0) {
    console.error("Taxonomia estrutural invalida:\n");
    for (const violation of violations) {
      console.error(`- ${violation}`);
    }
    process.exit(1);
  }

  console.log("Taxonomia estrutural valida.");
}

const isEntrypoint = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return (
      fs.realpathSync(entry) === fs.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return path.resolve(entry) === fileURLToPath(import.meta.url);
  }
})();

if (isEntrypoint) {
  main();
}
