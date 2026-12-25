/**
 * territoryUrls - SSOT para URLs territoriais públicas.
 *
 * Nunca concatenar paths territoriais manualmente no app; usar estas funções.
 *
 * Hierarquia canônica:
 *   Cidade:   /:state/:city
 *   Território: /:state/:city/:territorySlug
 *   Módulo:   /:state/:city/:territorySlug?/:module
 *   Entidade: /:state/:city/:territorySlug?/:module/:entitySlug
 *
 * O território é sempre o contêiner. Community é um módulo irmão de Empresas,
 * Mapa, Perto de mim etc. Não existem aliases públicos module-first nem
 * redirects de compatibilidade para a arquitetura anterior.
 */

import { getStateByCode, getStateByNameOrCode } from '@/core/location/data/brazilianStates';
import { isValidSlug } from '@/shared/validation/validators/common.validators';
import type { Location } from '@/core/location/types';
import type { TerritorialGroup } from '@/core/territorial/contracts';
import { ROUTING_MODULE_SLUGS } from '@/shared/config/moduleSlugs';
import { resolveOptionalSafeInternalPath } from '@/shared/utils/safeRedirect';
import { slugifyTerritory } from '@/shared/utils/slugify';

export const MODULE_SLUGS = ROUTING_MODULE_SLUGS;
export type ModuleSlug = typeof MODULE_SLUGS[keyof typeof MODULE_SLUGS];

export const COMMUNITY_CANONICAL_SUFFIX_SEGMENTS = [
  'feed',
  'grupos',
  'alertas',
  'problemas',
  'achados-e-perdidos',
  'interesse',
  'comunicacao',
] as const;

export type CommunityCanonicalSuffixSegment = (typeof COMMUNITY_CANONICAL_SUFFIX_SEGMENTS)[number];

const COMMUNITY_CANONICAL_SUFFIX_SET = new Set<string>(COMMUNITY_CANONICAL_SUFFIX_SEGMENTS);

const MODULE_SLUG_SET = new Set<string>(Object.values(MODULE_SLUGS));
const SENTINEL_SEGMENTS = new Set(['undefined', 'null', 'nan']);

/** Slug territorial provado: canônico (minúsculas), nunca sentinela/módulo/sufixo. */
function proveTerritorySlug(segment: string | undefined): string | null {
  if (typeof segment !== 'string') return null;
  const slug = segment.toLowerCase();
  if (!isValidSlug(slug) || SENTINEL_SEGMENTS.has(slug)) return null;
  if (MODULE_SLUG_SET.has(slug) || COMMUNITY_CANONICAL_SUFFIX_SET.has(slug)) return null;
  return slug;
}

/**
 * Base territorial provada: UF real (SSOT brazilianStates) + cidade slug
 * canônico + territórios slug canônicos. UF inventada (`/xx/...`), cidade
 * módulo/sentinela ou segmento não canônico não afirmam território.
 */
function proveTerritoryBaseParts(
  parts: readonly string[],
  maxParts: number,
): string[] | null {
  if (parts.length < 2 || parts.length > maxParts) return null;
  const state = getStateByCode(parts[0] ?? '');
  if (!state) return null;
  const rest: string[] = [];
  for (const part of parts.slice(1)) {
    const slug = proveTerritorySlug(part);
    if (!slug) return null;
    rest.push(slug);
  }
  return [state.code, ...rest];
}

export function cleanPublicRouteSegment(value: string, label: string): string {
  const segment = value.trim().replace(/^\/+|\/+$/g, '');
  const safeSegmentPath = segment ? resolveOptionalSafeInternalPath(`/${segment}`) : null;

  if (
    !segment ||
    segment === '.' ||
    segment === '..' ||
    /[\\/?#]/.test(segment) ||
    safeSegmentPath !== `/${segment}`
  ) {
    throw new Error(`${label} exige um unico segmento de URL seguro.`);
  }
  return segment;
}

export function isCommunityCanonicalSuffixSegment(segment: string | undefined): boolean {
  return Boolean(segment && COMMUNITY_CANONICAL_SUFFIX_SET.has(segment));
}

export function isCommunityRouteSuffixSegment(segment: string | undefined): boolean {
  return isCommunityCanonicalSuffixSegment(segment);
}

export function extractCommunityTerritoryBaseUrl(pathname: string): string | null {
  const parts = pathname.split('/').filter(Boolean);
  const moduleIndex =
    parts[2]?.toLowerCase() === MODULE_SLUGS.community
      ? 2
      : parts[3]?.toLowerCase() === MODULE_SLUGS.community
        ? 3
        : -1;
  if (moduleIndex < 0) return null;
  const proven = proveTerritoryBaseParts(parts.slice(0, moduleIndex), 3);
  return proven ? `/${proven.join('/')}` : null;
}

export function isEntityDetailRoute(pathname: string): boolean {
  const segments = pathname.split('/').filter(Boolean);
  return segments.length >= 5;
}

export function geoPathToPublicUrl(geoPath: string): string {
  return normalizePublicTerritoryPath(geoPath);
}

export function normalizePublicTerritoryPath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) return '/';

  const cleanedParts = parts.map((part) =>
    cleanPublicRouteSegment(part, 'segmento territorial'),
  );
  const normalizedParts = cleanedParts[0] === 'br' ? cleanedParts.slice(1) : cleanedParts;
  return '/' + normalizedParts.join('/');
}

export function buildPublicTerritoryBaseUrlFromInput(
  state: string,
  city: string,
  territory?: string,
): string {
  const stateEntry = getStateByNameOrCode(state);
  if (!stateEntry) {
    throw new Error('buildPublicTerritoryBaseUrlFromInput exige estado brasileiro valido.');
  }

  const citySlug = proveTerritorySlug(slugifyTerritory(city));
  if (!citySlug) {
    throw new Error('buildPublicTerritoryBaseUrlFromInput exige cidade valida.');
  }

  // Território informado mas sem prova não cai para a cidade em silêncio:
  // afirmar a cidade quando o bairro/grupo foi pedido é território errado.
  let territorySlug = '';
  if (territory !== undefined && territory.trim() !== '') {
    territorySlug = proveTerritorySlug(slugifyTerritory(territory)) ?? '';
    if (!territorySlug) {
      throw new Error('buildPublicTerritoryBaseUrlFromInput exige territorio valido.');
    }
  }
  return `/${[stateEntry.code, citySlug, territorySlug].filter(Boolean).join('/')}`;
}

export function buildCityTerritoryBaseUrl(territoryBaseUrl: string): string {
  const parts = normalizePublicTerritoryPath(territoryBaseUrl)
    .split('/')
    .filter(Boolean);

  const proven = proveTerritoryBaseParts(parts.slice(0, 2), 2);
  if (!proven) {
    throw new Error('buildCityTerritoryBaseUrl exige /:state/:city.');
  }

  return `/${proven.join('/')}`;
}

function buildScopedTerritoryBaseUrl(territoryBaseUrl: string): string {
  const parts = normalizePublicTerritoryPath(territoryBaseUrl)
    .split('/')
    .filter(Boolean);

  const proven = proveTerritoryBaseParts(parts.slice(0, 3), 3);
  if (!proven) {
    throw new Error('buildScopedTerritoryBaseUrl exige /:state/:city.');
  }

  return `/${proven.join('/')}`;
}

export function hasPublicCityTerritoryPath(path: string | null | undefined): boolean {
  if (!path) return false;
  try {
    const parts = normalizePublicTerritoryPath(path).split('/').filter(Boolean);
    return proveTerritoryBaseParts(parts.slice(0, 2), 2) !== null;
  } catch {
    return false;
  }
}

export function buildLocationBaseUrl(location: Location): string {
  return geoPathToPublicUrl(location.geographic_path);
}

export function buildGroupBaseUrl(group: TerritorialGroup, cityPath: string): string {
  const publicCity = buildCityTerritoryBaseUrl(cityPath);
  return `${publicCity}/${cleanPublicRouteSegment(group.slug, 'slug do grupo territorial')}`;
}

export function buildLocationModuleUrl(location: Location, module: ModuleSlug): string {
  return buildModuleTerritoryUrl(module, buildLocationBaseUrl(location));
}

export function buildGroupModuleUrl(
  group: TerritorialGroup,
  cityPath: string,
  module: ModuleSlug,
): string {
  return buildModuleTerritoryUrl(module, buildGroupBaseUrl(group, cityPath));
}

export function buildTerritoryBaseUrl(
  territory:
    | { kind: 'location'; location: Location }
    | { kind: 'group'; group: TerritorialGroup; cityPath: string },
): string {
  if (territory.kind === 'location') {
    return buildLocationBaseUrl(territory.location);
  }
  return buildGroupBaseUrl(territory.group, territory.cityPath);
}

export function buildTerritoryModuleUrl(
  territory:
    | { kind: 'location'; location: Location }
    | { kind: 'group'; group: TerritorialGroup; cityPath: string },
  module: ModuleSlug,
): string {
  return buildModuleTerritoryUrl(module, buildTerritoryBaseUrl(territory));
}

export function buildModuleTerritoryUrl(module: ModuleSlug, territoryBaseUrl: string): string {
  if (!MODULE_SLUG_SET.has(module)) {
    throw new Error('buildModuleTerritoryUrl exige modulo territorial valido.');
  }
  const parts = normalizePublicTerritoryPath(territoryBaseUrl)
    .split('/')
    .filter(Boolean);
  // Sem base provada não existe rota de módulo: `/` viraria alias
  // module-first, que a arquitetura territorial não admite.
  const proven = proveTerritoryBaseParts(parts, 4);
  if (!proven) {
    throw new Error('buildModuleTerritoryUrl exige base territorial /:state/:city.');
  }
  return `/${proven.join('/')}/${module}`;
}

export function buildModuleTerritoryUrlFromSegments(
  module: ModuleSlug,
  state: string,
  city: string,
  suffixSegments: readonly string[] = [],
): string {
  return buildModuleTerritoryUrl(module, [state, city, ...suffixSegments].join('/'));
}

export function buildModuleTerritoryEntityUrl(
  module: ModuleSlug,
  territoryBaseUrl: string,
  entitySlug: string,
): string {
  const normalizedSlug = cleanPublicRouteSegment(entitySlug, 'slug de entidade');
  return `${buildModuleTerritoryUrl(module, territoryBaseUrl)}/${normalizedSlug}`;
}

export function buildCommunityTerritoryUrl(territoryBaseUrl: string, suffix = ''): string {
  const scopedBase = buildScopedTerritoryBaseUrl(territoryBaseUrl);
  const normalizedSuffix = suffix ? `/${suffix.replace(/^\/+/, '')}` : '';
  return `${buildModuleTerritoryUrl(MODULE_SLUGS.community, scopedBase)}${normalizedSuffix}`;
}

export function buildCommunityScopedUrl(communityBaseUrl: string, suffix = ''): string {
  const cleanBase = communityBaseUrl.trim().replace(/\/+$/g, '');
  if (!cleanBase.startsWith('/') || cleanBase === '/' || /[?#]/.test(cleanBase)) {
    throw new Error('buildCommunityScopedUrl exige uma base publica de comunidade.');
  }

  const suffixSegments = suffix
    .split('/')
    .filter(Boolean)
    .map((segment) => cleanPublicRouteSegment(segment, 'sufixo da comunidade'));

  if (!suffixSegments.length) return cleanBase;

  const suffixPath = suffixSegments.join('/');
  return cleanBase.endsWith(`/${suffixPath}`)
    ? cleanBase
    : `${cleanBase}/${suffixPath}`;
}

export type CommunityTabSuffix = 'feed' | 'grupos';

export function buildCommunityTabUrlFromPath(pathname: string, tab: CommunityTabSuffix): string | null {
  const territoryBase = extractCommunityTerritoryBaseUrl(pathname);
  if (!territoryBase) return null;
  return buildCommunityTerritoryUrl(territoryBase, tab);
}

export function extractRouteContext(pathname: string): {
  module: ModuleSlug | null;
  suffix: string;
} {
  const parts = pathname.split('/').filter(Boolean);
  const moduleValues = new Set<string>(Object.values(MODULE_SLUGS));

  let moduleIndex = -1;
  if (moduleValues.has(parts[0] ?? '')) {
    if (!/^[a-z]{2}$/i.test(parts[1] ?? '')) moduleIndex = 0;
  } else if (/^[a-z]{2}$/i.test(parts[0] ?? '') && parts[1]) {
    if (moduleValues.has(parts[2] ?? '')) moduleIndex = 2;
    else if (moduleValues.has(parts[3] ?? '')) moduleIndex = 3;
  }

  if (moduleIndex < 0) return { module: null, suffix: '' };

  const module = parts[moduleIndex] as ModuleSlug;
  const suffixParts = parts.slice(moduleIndex + 1);
  return {
    module,
    suffix: suffixParts.length ? `/${suffixParts.join('/')}` : '',
  };
}