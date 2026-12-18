#!/usr/bin/env tsx

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const RUNTIME_ROOTS = [
  path.join(ROOT, "src"),
  path.join(ROOT, "supabase", "functions"),
];
const TERRITORIAL_OWNER_ROOT = "src/core/territorial/";

const LEGACY_GROUP_REPOSITORY_IMPORT =
  "@/core/location/repositories/createTerritorialGroupRepository";
const RETIRED_GROUP_READ_SERVICE_IMPORT =
  "@/core/location/services/TerritorialGroupsReadService";
// Acesso direto a tabela territorial nao pode escapar do ratchet trocando o
// literal por alias ou por forma sintatica: o proprio owner le via
// `const TABLE = 'locations'` + `.from(TABLE)`, e o mesmo molde fora do
// owner e detectado por findTableAccessIndexes (scanner, nao regex unico):
// literal/template/concatenacao ('loc' + 'ations'), alias const/let/var e
// campo de classe (.from(this.TABLE)), propriedade de objeto declarado no
// arquivo (.from(TABLES.locations)), generico de qualquer profundidade
// (.from<Pick<Row, Extract<keyof Row, "name">>>('locations') -- o molde de
// WorkOpportunitiesService invisivel ate a onda 26), espaco/quebra entre
// .from, generico e parenteses, optional chaining (.from?.(...)) e cast
// apos o literal (.from('territorial_group_members' as never) -- o bypass
// real de LocationGeocodingService, invisivel ao regex ate a onda 27).
// Residuo conhecido (fora deste ratchet): alias importado de outro modulo
// e nome computado dinamicamente -- nenhum legado atual usa essas formas.
function skipWhitespaceAndComments(content: string, index: number): number {
  let i = index;
  for (;;) {
    while (i < content.length && /\s/.test(content[i])) i += 1;
    if (content.startsWith("//", i)) {
      const newline = content.indexOf("\n", i);
      i = newline === -1 ? content.length : newline + 1;
    } else if (content.startsWith("/*", i)) {
      const close = content.indexOf("*/", i + 2);
      i = close === -1 ? content.length : close + 2;
    } else {
      return i;
    }
  }
}

function parseStringLiteral(
  content: string,
  index: number,
): { value: string; end: number } | null {
  const quote = content[index];
  if (quote !== "'" && quote !== '"' && quote !== "`") return null;
  if (quote === "`") {
    const interpolated = content
      .slice(index)
      .match(/^`\$\{\s*(['"])([^'"]*)\1\s*\}`/);
    if (interpolated) {
      return { value: interpolated[2], end: index + interpolated[0].length };
    }
  }
  let i = index + 1;
  let value = "";
  while (i < content.length) {
    const char = content[i];
    if (char === "\\") {
      value += content[i + 1] ?? "";
      i += 2;
    } else if (char === quote) {
      return { value, end: i + 1 };
    } else if (quote === "`" && content.startsWith("${", i)) {
      return null;
    } else if (quote !== "`" && char === "\n") {
      return null;
    } else {
      value += char;
      i += 1;
    }
  }
  return null;
}

// 'loc' + 'ations' resolve para o nome da tabela; concatenacao com algo
// que nao seja literal e dinamica e nao resolve (residuo documentado).
function parseStringConcatenation(
  content: string,
  index: number,
): { value: string; end: number } | null {
  const first = parseStringLiteral(content, index);
  if (!first) return null;
  let { value, end } = first;
  for (;;) {
    const plus = skipWhitespaceAndComments(content, end);
    if (content[plus] !== "+") return { value, end };
    const nextStart = skipWhitespaceAndComments(content, plus + 1);
    const next = parseStringLiteral(content, nextStart);
    if (!next) return null;
    value += next.value;
    end = next.end;
  }
}

// Generico balanceado de qualquer profundidade: <Pick<Row, "name">> nao
// encerra no primeiro ">". Strings e "=>" nao contam como fechamento.
function skipBalancedGeneric(content: string, index: number): number | null {
  let depth = 0;
  let i = index;
  while (i < content.length) {
    const char = content[i];
    if (char === "'" || char === '"' || char === "`") {
      const literal = parseStringLiteral(content, i);
      if (!literal) return null;
      i = literal.end;
    } else if (content.startsWith("=>", i)) {
      i += 2;
    } else if (char === "<") {
      depth += 1;
      i += 1;
    } else if (char === ">") {
      depth -= 1;
      i += 1;
      if (depth === 0) return i;
    } else if (char === ";" || char === "(") {
      return null;
    } else {
      i += 1;
    }
  }
  return null;
}

function findTableAccessIndexes(content: string, table: string): number[] {
  const indexes: number[] = [];

  const aliasNames = new Set<string>();
  const aliasDeclRe =
    /(?:^|[;{}\n,(])\s*(?:export\s+)?(?:const|let|var|private|public|protected|readonly|static|declare|\s)+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=;\n]+)?=(?!=)\s*/gm;
  for (const match of content.matchAll(aliasDeclRe)) {
    const rhsStart = (match.index ?? 0) + match[0].length;
    const parsed = parseStringConcatenation(content, rhsStart);
    if (parsed?.value === table) aliasNames.add(match[1]);
  }

  // const TABLES = { locations: 'locations' } + .from(TABLES.locations)
  const objectAliases = new Map<string, Map<string, string>>();
  const objectDeclRe =
    /\b(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=;]+)?=\s*\{/g;
  for (const match of content.matchAll(objectDeclRe)) {
    const bodyStart = (match.index ?? 0) + match[0].length;
    let depth = 1;
    let i = bodyStart;
    while (i < content.length && depth > 0) {
      if (content[i] === "{") depth += 1;
      else if (content[i] === "}") depth -= 1;
      i += 1;
    }
    const body = content.slice(bodyStart, i - 1);
    const properties = new Map<string, string>();
    for (const property of body.matchAll(
      /([A-Za-z_$][A-Za-z0-9_$]*|["'][^"']+["'])\s*:\s*(["'`])([^"'`]*)\2/g,
    )) {
      properties.set(property[1].replace(/^["']|["']$/g, ""), property[3]);
    }
    if (properties.size > 0) objectAliases.set(match[1], properties);
  }

  for (const match of content.matchAll(/\.from\b/g)) {
    const start = match.index ?? 0;
    let i = skipWhitespaceAndComments(content, start + ".from".length);
    if (content[i] === "<") {
      const afterGeneric = skipBalancedGeneric(content, i);
      if (afterGeneric === null) continue;
      i = skipWhitespaceAndComments(content, afterGeneric);
    }
    if (content.startsWith("?.", i)) {
      i = skipWhitespaceAndComments(content, i + 2);
    }
    if (content[i] !== "(") continue;
    i = skipWhitespaceAndComments(content, i + 1);
    if (content[i] === "(") i = skipWhitespaceAndComments(content, i + 1);

    const literal = parseStringConcatenation(content, i);
    if (literal) {
      if (literal.value === table) indexes.push(start);
      continue;
    }

    const identifier = content
      .slice(i)
      .match(
        /^(?:this\.)?([A-Za-z_$][A-Za-z0-9_$]*)(?:\.([A-Za-z_$][A-Za-z0-9_$]*)|\[\s*(["'])([^"']+)\3\s*\])?/,
      );
    if (!identifier) continue;
    const [, name, dotProperty, , bracketProperty] = identifier;
    const property = dotProperty ?? bracketProperty;
    if (property === undefined) {
      if (aliasNames.has(name)) indexes.push(start);
    } else if (objectAliases.get(name)?.get(property) === table) {
      indexes.push(start);
    }
  }

  return indexes.sort((a, b) => a - b);
}

function accessesTable(content: string, table: string): boolean {
  return findTableAccessIndexes(content, table).length > 0;
}
// Leitura de `locations` pertence ao owner core/location (projecao enxuta,
// paginacao completa, erro != vazio). Leitores diretos legados fora do owner
// ficam numa allowlist monotonica: entrada nova e proibida (delegar ao
// repositorio do owner); ao delegar um legado, remover a entrada daqui.
// Joins embutidos (location:locations!location_id(...)) nao sao leitura
// direta da tabela e nao entram neste ratchet.
const LOCATION_OWNER_ROOTS = ["src/core/location/", "src/core/territorial/"];
const LEGACY_LOCATION_READERS = new Set([
  "supabase/functions/_shared/mobilityCreationAuthorization.ts",
  "supabase/functions/admin-highlights-rpc/index.ts",
  "supabase/functions/admin-rollout-rpc/index.ts",
  "supabase/functions/mobility-pricing-rpc/index.ts",
  "supabase/functions/territorial-get-tree/index.ts",
  "supabase/functions/territory-ai-content/index.ts",
]);

// Boundary nao e leitura legada delegavel: a projecao do owner
// (LOCATION_COLUMNS) nao inclui locations.boundary, e geospatial e a
// autoridade declarada de boundary (GEOSPATIAL_RULES.md; writer update-only
// ja ratchetado abaixo). Estes dois leitores sao autoridade explicita com
// escopo travado: todo acesso a locations neles tem de ser boundary-scoped
// (select("boundary") ou update({ boundary })), senao e violacao -- nao
// podem virar leitores genericos de locations pela porta da autoridade.
const LOCATION_BOUNDARY_READERS = new Set([
  "src/core/geospatial/repositories/GeospatialRepositorySupabase.ts",
  "src/core/geospatial/services/BoundaryService.ts",
]);

const RETIRED_LOCATION_GROUP_FILES = [
  "src/core/location/hooks/useTerritorialGroups.ts",
  "src/core/location/services/SelectorTerritoryService.ts",
  "src/core/location/services/TerritorialGroupsReadService.ts",
  "src/core/location/repositories/ITerritorialGroupRepository.ts",
  "src/core/location/repositories/TerritorialGroupRepositorySupabase.ts",
  "src/core/location/repositories/createTerritorialGroupRepository.ts",
] as const;

// Hardened backend gateways are explicit operations, not alternate domain
// implementations. Visibility mutations may update metadata only and are
// invoked through the territorial management authority.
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
const TERRITORIAL_LANDING_ADAPTER = "src/core/landing/services/territorialLanding.queries.ts";
const CODE_FILE_RE = /\.(ts|tsx|js|jsx)$/;

type TableWriteOperation = "insert" | "update" | "upsert" | "delete";

function normalize(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

function isRuntimeCodeFile(filePath: string): boolean {
  const normalized = normalize(filePath);
  return (
    CODE_FILE_RE.test(normalized) &&
    !normalized.includes("/__tests__/") &&
    !normalized.includes(".test.") &&
    !normalized.includes(".spec.")
  );
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(fullPath));
    else if (entry.isFile() && isRuntimeCodeFile(fullPath)) files.push(fullPath);
  }
  return files;
}

function findTableWrites(content: string, table: string): TableWriteOperation[] {
  const writes: TableWriteOperation[] = [];

  for (const start of findTableAccessIndexes(content, table)) {
    const semicolon = content.indexOf(";", start);
    const end = semicolon === -1 ? Math.min(content.length, start + 2000) : semicolon + 1;
    const chain = content.slice(start, end);
    const operation = chain.match(/\.(insert|update|upsert|delete)\s*\(/)?.[1] as
      | TableWriteOperation
      | undefined;
    if (operation) writes.push(operation);
  }

  return writes;
}

function validateLocationWriter(
  relative: string,
  content: string,
  writes: TableWriteOperation[],
  violations: string[],
): void {
  if (writes.length === 0) return;

  if (relative === LOCATION_STRUCTURAL_WRITER) {
    if (!content.includes("TERRITORIAL_VISIBILITY_METADATA_KEYS")) {
      violations.push(
        `${relative}: structural location writer must preserve territorial visibility metadata ownership.`,
      );
    }
    if (!content.includes(".eq('metadata', toJsonMetadata(expectedMetadata))")) {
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
    if (!content.includes("boundary: boundary as unknown")) {
      violations.push(`${relative}: geospatial location writer may update boundary only.`);
    }
    return;
  }

  if (relative === LOCATION_VISIBILITY_EDGE) {
    if (writes.some((operation) => operation !== "update")) {
      violations.push(`${relative}: territorial location visibility authority is metadata-update-only.`);
    }
    if (!content.includes("[canonicalFlag]: value")) {
      violations.push(`${relative}: visibility Edge Function must remain scoped to canonical metadata flags.`);
    }
    return;
  }

  violations.push(
    `${relative}: direct locations mutation is forbidden. Structural CRUD belongs to ${LOCATION_STRUCTURAL_WRITER}; boundary enrichment belongs to ${LOCATION_BOUNDARY_WRITER}; territorial visibility belongs to ${LOCATION_VISIBILITY_EDGE}.`,
  );
}

function main(): void {
  const violations: string[] = [];

  for (const retired of RETIRED_LOCATION_GROUP_FILES) {
    if (fs.existsSync(path.join(ROOT, retired))) {
      violations.push(`${retired}: retired territorial-group artifact was recreated under core/location.`);
    }
  }

  const runtimeFiles = RUNTIME_ROOTS.flatMap(walk);

  for (const filePath of runtimeFiles) {
    const relative = normalize(path.relative(ROOT, filePath));
    const content = fs.readFileSync(filePath, "utf8");
    const isSourceFile = relative.startsWith("src/");

    if (isSourceFile && content.includes(RETIRED_GROUP_READ_SERVICE_IMPORT)) {
      violations.push(
        `${relative}: retired TerritorialGroupsReadService import is forbidden. Consume @/core/territorial instead.`,
      );
    }

    if (isSourceFile && content.includes(LEGACY_GROUP_REPOSITORY_IMPORT)) {
      violations.push(
        `${relative}: retired territorial-group repository import from core/location is forbidden. Consume @/core/territorial instead.`,
      );
    }

    if (accessesTable(content, "territorial_groups") || accessesTable(content, "territorial_group_members")) {
      if (isSourceFile && !relative.startsWith(TERRITORIAL_OWNER_ROOT)) {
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
      const groupWrites = findTableWrites(content, "territorial_groups");
      if (groupWrites.length > 0) {
        violations.push(
          `${relative}: highlights territory gateway must remain read-only.`,
        );
      }
      if (!content.includes('.from("territorial_groups")') || !content.includes('.select("id")')) {
        violations.push(
          `${relative}: highlights territory gateway must use a minimal territorial_groups id projection.`,
        );
      }
    }

    if (relative === GROUP_VISIBILITY_EDGE) {
      const groupWrites = findTableWrites(content, "territorial_groups");
      if (groupWrites.length === 0 || groupWrites.some((operation) => operation !== "update")) {
        violations.push(`${relative}: group visibility gateway must remain update-only.`);
      }
      if (!content.includes("[canonicalFlag]: value")) {
        violations.push(`${relative}: group visibility gateway must remain scoped to canonical metadata flags.`);
      }
    }

    const locationWrites = findTableWrites(content, "locations");
    validateLocationWriter(relative, content, locationWrites, violations);

    if (LOCATION_BOUNDARY_READERS.has(relative)) {
      for (const accessStart of findTableAccessIndexes(content, "locations")) {
        const semicolon = content.indexOf(";", accessStart);
        const chain = content.slice(
          accessStart,
          semicolon === -1 ? accessStart + 2000 : semicolon + 1,
        );
        const selects = [...chain.matchAll(/\.select\(\s*(["'])([^"']*)\1/g)].map(
          (selectMatch) => selectMatch[2],
        );
        const updatesBoundary = /\.update\(\s*\{[^}]*\bboundary\s*:/.test(chain);
        const boundaryScoped =
          (selects.includes("boundary") || updatesBoundary) &&
          selects.every(
            (projection) =>
              projection === "boundary" || (projection === "id" && updatesBoundary),
          );
        if (!boundaryScoped) {
          violations.push(
            `${relative}: geospatial boundary authority may access locations only boundary-scoped (select("boundary") or update({ boundary })); delegate any other locations read to the core/location owner.`,
          );
        }
      }
    }

    if (
      accessesTable(content, "locations") &&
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
      /TerritorialGroup/.test(path.basename(relative))
    ) {
      violations.push(
        `${relative}: territorial-group artifact under core/location is forbidden; group ownership belongs to core/territorial.`,
      );
    }
  }

  for (const gateway of TERRITORIAL_BACKEND_GROUP_GATEWAYS) {
    if (!fs.existsSync(path.join(ROOT, gateway))) {
      violations.push(`${gateway}: authorized territorial backend gateway is missing.`);
    }
  }

  const locationTypesPath = path.join(ROOT, LOCATION_TYPES);
  if (fs.existsSync(locationTypesPath)) {
    const locationTypes = fs.readFileSync(locationTypesPath, "utf8");
    if (/export\s+interface\s+TerritorialGroup\b/.test(locationTypes)) {
      violations.push(`${LOCATION_TYPES}: TerritorialGroup must not be declared by core/location.`);
    }
    if (/export\s+const\s+TERRITORIAL_GROUP_STATUS\b/.test(locationTypes)) {
      violations.push(`${LOCATION_TYPES}: territorial group status must be owned by core/territorial.`);
    }
    if (!locationTypes.includes("@/core/territorial/contracts")) {
      violations.push(`${LOCATION_TYPES}: temporary group compatibility types must re-export core/territorial contracts.`);
    }
  }

  const locationBarrelPath = path.join(ROOT, LOCATION_BARREL);
  if (fs.existsSync(locationBarrelPath)) {
    const locationBarrel = fs.readFileSync(locationBarrelPath, "utf8");
    if (/TerritorialGroupRepository|createTerritorialGroupRepository/.test(locationBarrel)) {
      violations.push(`${LOCATION_BARREL}: location public API must not export territorial-group persistence.`);
    }
  }

  const landingServicePath = path.join(ROOT, LANDING_SERVICE);
  const territorialLandingPath = path.join(ROOT, TERRITORIAL_LANDING_ADAPTER);
  if (!fs.existsSync(territorialLandingPath)) {
    violations.push(`${TERRITORIAL_LANDING_ADAPTER}: canonical Landing territorial adapter is missing.`);
  }
  if (fs.existsSync(landingServicePath)) {
    const landingService = fs.readFileSync(landingServicePath, "utf8");
    if (!landingService.includes('./territorialLanding.queries')) {
      violations.push(`${LANDING_SERVICE}: territorial Landing exports must come from territorialLanding.queries.`);
    }
  }

  for (const legacyReader of LEGACY_LOCATION_READERS) {
    const legacyPath = path.join(ROOT, legacyReader);
    if (
      !fs.existsSync(legacyPath) ||
      !accessesTable(fs.readFileSync(legacyPath, "utf8"), "locations")
    ) {
      console.warn(
        `Territory SSOT warning: ${legacyReader} no longer reads locations directly; remove it from LEGACY_LOCATION_READERS (monotonic allowlist).`,
      );
    }
  }

  for (const boundaryReader of LOCATION_BOUNDARY_READERS) {
    const boundaryPath = path.join(ROOT, boundaryReader);
    if (
      !fs.existsSync(boundaryPath) ||
      !accessesTable(fs.readFileSync(boundaryPath, "utf8"), "locations")
    ) {
      console.warn(
        `Territory SSOT warning: ${boundaryReader} no longer accesses locations; remove it from LOCATION_BOUNDARY_READERS.`,
      );
    }
  }

  if (violations.length > 0) {
    console.error("Territory SSOT violations:\n");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }

  console.log(
    "Territory SSOT valid: core/location owns structural geography and locations reads (legacy readers allowlisted, monotonic); core/territorial owns groups and visibility orchestration; geospatial owns boundary enrichment only (boundary readers are explicit authority, boundary-scoped); hardened Edge Functions are explicit backend gateways; legacy group repository paths are fully retired.",
  );
}

main();