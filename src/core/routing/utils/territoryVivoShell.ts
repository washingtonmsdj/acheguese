import { isReservedSlug } from "@/core/routing/reservedSlugs";
import { parsePublicTerritoryPath } from "@/core/routing/utils/publicTerritoryPath";
import { MODULE_SLUGS } from "@/core/routing/utils/territoryUrls";
import { getAppModuleSlugFromPath } from "@/shared/config/moduleSlugs";

/**
 * Classificacao do shell TerritoryVivo (SSOT do predicado que vivia inline
 * no AppLayoutSidebar).
 *
 * Inventario do marco <main> dos filhos (lane TerritoryVivo, 2026-12-14):
 * o shell e um <div> — nunca <main> — e o filho e dono do marco em todos
 * os estados, inclusive loading/gate/erro:
 * - conta/settings (/conta e subrotas de configuracao): o shell nem
 *   declara id; AccountSettingsShell declara <main id="main-content"> e
 *   os estados anteriores a ele (ProtectedRoute, ContaHub) declaram o
 *   mesmo marco, mutuamente exclusivos.
 * - /conta/editar/:profileId e /u/:username: o shell declara o alvo do
 *   skip (div#main-content) e o filho declara o <main> sem id.
 * - modulo territorial canonico (cidade ou escopo, fora portal/detalhe
 *   de empresa): idem — TerritoryPortalPage/CategoryBusinessPage no
 *   estado resolvido, TerritorialLayout nos transitorios.
 * Se o shell um dia virar <main>, todos esses filhos precisam ser
 * rebaixados no mesmo PR para nao aninhar marco.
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
  usesTerritoryVivoShell: boolean;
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
  const usesTerritoryVivoShell =
    (isCanonicalTerritorialModuleRoute &&
      !isTerritoryPortalModuleRoute &&
      !isTerritoryBusinessDetailRoute) ||
    isAccountRoute ||
    isPublicPersonalProfileRoute;

  return {
    isBarePublicTerritorialRoute,
    isTerritoryPortalModuleRoute,
    isTerritoryBusinessDetailRoute,
    isCanonicalTerritorialModuleRoute,
    isAccountRoute,
    isPublicPersonalProfileRoute,
    usesTerritoryVivoShell,
  };
}

/**
 * Nos estados transitorios do TerritorialLayout (loading, territorio
 * inativo/restrito, modulo indisponivel) quem declara o <main> e o
 * proprio layout quando o shell nao declara marco nenhum: TerritoryVivo
 * (div#main-content) e portal territorial (div sem id, filho dono).
 * Na rota bare o wrapper do layout ja e <main id="main-content">, entao
 * o transitorio continua <div> para nao aninhar.
 */
export function territorialTransientOwnsMainLandmark(
  pathname: string,
): boolean {
  const classification = classifyTerritorialShellPath(pathname);
  return (
    classification.usesTerritoryVivoShell ||
    classification.isTerritoryPortalModuleRoute
  );
}
