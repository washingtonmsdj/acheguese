/**
 * AppLayoutSidebar
 *
 * Layout global unificado da aplicação autenticada e das superfícies públicas
 * que ainda não possuem shell territorial próprio.
 *
 * Mensagens e Notificações são capabilities horizontais ativas e participam
 * deste shell independentemente das verticais que forneçam providers/eventos.
 * Domínios pausados permanecem fora da navegação e do grafo ativo.
 */

import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { getActiveTerritoryNavigationModeIds } from "@/app/config/territoryNavigationScope";
import { prefetchRouteByHref, scheduleIdleRouteWarmup } from "@/app/routes/prefetch";
import { TerritoryMismatchBanner } from "@/core/location/components/TerritoryMismatchBanner";
import { messagingRoutes } from "@/core/messaging/routes/messagingRoutes";
import { BottomNav } from "@/core/navigation/BottomNav";
import {
  ACCOUNT_PATHS,
  ACCOUNT_SETTINGS_SHELL_PATHS,
} from "@/core/routing/config/account";
import { OFFLINE_SETTINGS_PATH } from "@/core/routing/config/platformSettings";
import { MODULE_SLUGS } from "@/core/routing/utils/territoryUrls";
import { classifyTerritorialShellPath } from "@/core/routing/utils/territoryVivoShell";
import {
  DATA_PROTECTION_CONTACT_PATH,
  PRIVACY_POLICY_PATH,
  TERMS_OF_SERVICE_PATH,
} from "@/shared/constants/legal";
import { SidebarProvider } from "@/shared/components/ui/sidebar";
import { AppSidebar } from "./navigation/AppSidebar";
import { AppTopbar } from "./navigation/AppTopbar";
import { TerritoryAdaptiveNavigation } from "./territory-vivo";

const MESSAGING_INBOX_PATH = messagingRoutes.inbox();
/** Módulos públicos sem território na URL: usam a moldura PublicModuleFrame. */
const PUBLIC_MODULE_PATHS = new Set<string>(
  [
    MODULE_SLUGS.business,
    MODULE_SLUGS.map,
    MODULE_SLUGS.nearby,
    MODULE_SLUGS.search,
  ].map((slug) => `/${slug}`),
);
const CHILD_OWNED_MAIN_ROUTES = new Set<string>([
  MESSAGING_INBOX_PATH,
  TERMS_OF_SERVICE_PATH,
  PRIVACY_POLICY_PATH,
  OFFLINE_SETTINGS_PATH,
  DATA_PROTECTION_CONTACT_PATH,
]);

export function AppLayoutSidebar() {
  const { pathname } = useLocation();
  const activeNavigationModeIds = getActiveTerritoryNavigationModeIds();

  useEffect(() => {
    scheduleIdleRouteWarmup();
  }, []);

  const pathSegments = pathname.split("/").filter(Boolean);
  const {
    isBarePublicTerritorialRoute,
    isTerritoryPortalModuleRoute,
    isTerritoryBusinessDetailRoute,
    usesTerritoryVivoShell,
  } = classifyTerritorialShellPath(pathname);
  const isPublicBusinessLandingRoute =
    pathSegments[0] === MODULE_SLUGS.business &&
    pathSegments[1] !== "cadastrar";
  const isBusinessRegistrationRoute = pathname === "/empresas/cadastrar";
  const isPublicModuleRoute = PUBLIC_MODULE_PATHS.has(
    pathname.replace(/\/+$/, ""),
  );
  const isAccountOverview = pathname === ACCOUNT_PATHS.home;
  const accountUsesSettingsShell = ACCOUNT_SETTINGS_SHELL_PATHS.has(pathname);

  const hideGlobalSidebar =
    pathname === "/" ||
    isPublicModuleRoute ||
    isBarePublicTerritorialRoute ||
    isTerritoryPortalModuleRoute ||
    isTerritoryBusinessDetailRoute ||
    isPublicBusinessLandingRoute ||
    isBusinessRegistrationRoute;

  const isConversationRoute =
    pathname.startsWith(`${MESSAGING_INBOX_PATH}/`) && pathSegments.length >= 3;
  const childOwnsMainLandmark = CHILD_OWNED_MAIN_ROUTES.has(pathname);
  const useDocumentScrollPublicShell =
    pathname === "/" ||
    isPublicModuleRoute ||
    isBarePublicTerritorialRoute ||
    isTerritoryPortalModuleRoute ||
    isTerritoryBusinessDetailRoute ||
    isPublicBusinessLandingRoute ||
    isBusinessRegistrationRoute;
  const hideMobileBottomNav =
    pathname === "/" ||
    isPublicModuleRoute ||
    isBarePublicTerritorialRoute ||
    isTerritoryPortalModuleRoute ||
    isTerritoryBusinessDetailRoute ||
    isConversationRoute ||
    isBusinessRegistrationRoute;

  if (isConversationRoute) {
    return (
      <div className="messaging-route-shell h-[100dvh] w-full overflow-hidden bg-territory-canvas">
        <Outlet />
      </div>
    );
  }

  if (usesTerritoryVivoShell) {
    return (
      <>
        <div
          className={
            accountUsesSettingsShell
              ? "territory-vivo w-full"
              : "territory-vivo w-full md:pl-[4.5rem] xl:pl-44"
          }
        >
          <div
            id={accountUsesSettingsShell ? undefined : "main-content"}
            className="territory-vivo-safe-bottom min-h-[100dvh] min-w-0 max-md:h-[100dvh] max-md:overflow-y-auto max-md:scrollbar-hide"
            tabIndex={accountUsesSettingsShell ? undefined : -1}
          >
            <TerritoryMismatchBanner />
            <Outlet />
          </div>
        </div>
        <TerritoryAdaptiveNavigation
          hideMobile={accountUsesSettingsShell && !isAccountOverview}
          hideDesktop={accountUsesSettingsShell}
        />
      </>
    );
  }

  // Portal territorial, detalhe de empresa e módulos públicos declaram o
  // proprio <main> (portal/detalhe com data-skip-target): o wrapper do
  // layout vira <div> sem id para nao aninhar landmark nem duplicar o alvo
  // do skip link global.
  const hideSidebarChildOwnsMain =
    isTerritoryPortalModuleRoute ||
    isTerritoryBusinessDetailRoute ||
    isPublicModuleRoute;
  const HideSidebarContentElement = hideSidebarChildOwnsMain ? "div" : "main";

  if (hideGlobalSidebar) {
    return (
      <>
        <div
          className={
            useDocumentScrollPublicShell
              ? "flex min-h-screen w-full bg-territory-canvas"
              : "flex h-screen w-full overflow-hidden bg-territory-canvas"
          }
        >
          <HideSidebarContentElement
            id={hideSidebarChildOwnsMain ? undefined : "main-content"}
            className={
              useDocumentScrollPublicShell
                ? hideMobileBottomNav
                  ? "flex-1 flex flex-col min-w-0"
                  : "flex-1 flex flex-col min-w-0 pb-[calc(env(safe-area-inset-bottom)+6rem)]"
                : hideMobileBottomNav
                  ? "flex-1 overflow-y-auto flex flex-col min-h-0"
                  : "flex-1 overflow-y-auto flex flex-col min-h-0 pb-[calc(env(safe-area-inset-bottom)+6rem)]"
            }
            tabIndex={hideSidebarChildOwnsMain ? undefined : -1}
          >
            <TerritoryMismatchBanner />
            <div
              className={
                useDocumentScrollPublicShell ? "flex-1" : "flex-1 min-h-0"
              }
            >
              <Outlet />
            </div>
          </HideSidebarContentElement>
        </div>
        {!hideMobileBottomNav ? (
          <BottomNav
            prefetchRoute={prefetchRouteByHref}
            visibleModeIds={activeNavigationModeIds}
          />
        ) : null}
      </>
    );
  }

  const MainContentElement = childOwnsMainLandmark ? "div" : "main";

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-territory-canvas">
        <AppSidebar />

        <div className="flex-1 flex flex-col min-w-0 w-full">
          <AppTopbar />
          <MainContentElement
            id={childOwnsMainLandmark ? undefined : "main-content"}
            className={`flex-1 p-4 md:p-6 w-full overflow-y-auto${hideMobileBottomNav ? "" : " pb-[calc(env(safe-area-inset-bottom)+5rem)] md:pb-6"}`}
            tabIndex={childOwnsMainLandmark ? undefined : -1}
          >
            <TerritoryMismatchBanner />
            <Outlet />
          </MainContentElement>
        </div>
      </div>
      {!hideMobileBottomNav ? (
        <BottomNav
          prefetchRoute={prefetchRouteByHref}
          visibleModeIds={activeNavigationModeIds}
        />
      ) : null}
    </SidebarProvider>
  );
}
