import { isReservedSlug } from "@/core/routing/reservedSlugs";
import { parsePublicTerritoryPath } from "@/core/routing/utils/publicTerritoryPath";
import { MODULE_SLUGS } from "@/core/routing/utils/territoryUrls";
import { getAppModuleSlugFromPath } from "@/shared/config/moduleSlugs";

/**
 * Classificação das rotas territoriais, de conta e de perfil para a moldura
 * do aplicativo (AppLayoutSidebar). A moldura nunca é <main>: quem declara o
 * marco é sempre a página, inclusive nos estados de espera e de erro.
 */

const TERRITORY_PORTAL_MODULES = new Set<string>([
  MODULE_SLUGS.business,
  MODULE_SLUGS.map,
  MODULE_SLUGS.nearby,
  MODULE_SLUGS.search,
]);

export interface TerritorialShellClassification {
  isBarePublicTerritorialRoute: boolean;
  isTerritoryPortalModuleRoute: boolean;
  isTerritoryBusinessDetailRoute: boolean;
  isCanonicalTerritorialModuleRoute: boolean;
  isAccountRoute: boolean;
  isPublicPersonalProfileRoute: boolean;
}

export function classifyTerritorialShellPath(
  pathname: string,
): TerritorialShellClassification {
  const pathSegments = pathname.split("/").filter(Boolean);
  const parsedTerritory = parsePublicTerritoryPath(pathname);
  const hasCanonicalTerritory = Boolean(
    parsedTerritory.state && parsedTerritory.city,
  );
  const territorialModuleSlug = getAppModuleSlugFromPath(pathname);
  const isBarePublicTerritorialRoute =
    hasCanonicalTerritory &&
    !territorialModuleSlug &&
    pathSegments.length >= 2 &&
    pathSegments.length <= 3 &&
    !isReservedSlug(pathSegments[0] ?? "");
  const isCanonicalTerritorialModuleRoute =
    hasCanonicalTerritory && Boolean(territorialModuleSlug);
  const isTerritoryPortalModuleRoute = Boolean(
    parsedTerritory.territorySlug &&
      pathSegments.length === 4 &&
      territorialModuleSlug &&
      TERRITORY_PORTAL_MODULES.has(territorialModuleSlug),
  );
  const isTerritoryBusinessDetailRoute = Boolean(
    parsedTerritory.territorySlug &&
      pathSegments.length === 5 &&
      territorialModuleSlug === MODULE_SLUGS.business,
  );
  const isAccountRoute = pathSegments[0] === "conta";
  const isPublicPersonalProfileRoute =
    pathSegments[0] === "u" && pathSegments.length === 2;

  return {
    isBarePublicTerritorialRoute,
    isTerritoryPortalModuleRoute,
    isTerritoryBusinessDetailRoute,
    isCanonicalTerritorialModuleRoute,
    isAccountRoute,
    isPublicPersonalProfileRoute,
  };
}

