import { APP_MODULE_SLUGS } from "@/shared/config/moduleSlugs";
import { getStateByCode } from "@/core/location/data/brazilianStates";
import { TERRITORIAL_ROUTE_STATIC_SEGMENTS } from "@/core/routing/config/territorialRoutePatterns";
import { isCommunityRouteSuffixSegment } from "@/core/routing/utils/territoryUrls";
import { isValidSlug } from "@/shared/validation/validators/common.validators";

type ParsedPublicTerritoryPath = {
  state?: string;
  city?: string;
  territorySlug?: string;
};

const TERRITORIAL_MODULE_SEGMENT_SET = new Set<string>(
  Object.values(APP_MODULE_SLUGS),
);

const CITY_LEVEL_STATIC_SEGMENT_SET = new Set<string>([
  TERRITORIAL_ROUTE_STATIC_SEGMENTS.searchAlias,
  TERRITORIAL_ROUTE_STATIC_SEGMENTS.communication,
]);

export function isCommunityTerritoryStaticSegment(
  segment: string | undefined,
): boolean {
  if (!segment) return false;
  const normalized = segment.toLowerCase();
  return (
    TERRITORIAL_MODULE_SEGMENT_SET.has(normalized) ||
    isCommunityRouteSuffixSegment(normalized)
  );
}

/**
 * Fail-closed: só território provado sai daqui — UF real (SSOT
 * brazilianStates) e cidade/território como slugs canônicos (SSOT
 * isValidSlug, minúsculos). UF inventada (`/xx/...`), cidade ou território
 * fora do formato de slug nunca viram território afirmado para sidebar,
 * navegação, shell territorial ou resolução de URL; caixa alta é
 * canonicalizada para a forma pública minúscula, e módulo em caixa alta
 * continua módulo, não território.
 */
export function parsePublicTerritoryPath(
  pathname: string,
): ParsedPublicTerritoryPath {
  if (typeof pathname !== "string") return {};

  const parts = pathname
    .split("/")
    .filter(Boolean)
    .map((part) => part.toLowerCase());
  const [state, city, third] = parts;

  if (!state || !getStateByCode(state) || !city || !isValidSlug(city)) {
    return {};
  }

  if (
    !third ||
    TERRITORIAL_MODULE_SEGMENT_SET.has(third) ||
    CITY_LEVEL_STATIC_SEGMENT_SET.has(third)
  ) {
    return { state, city, territorySlug: undefined };
  }

  if (!isValidSlug(third)) return {};

  return { state, city, territorySlug: third };
}
