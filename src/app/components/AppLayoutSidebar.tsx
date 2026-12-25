/**
 * AppLayoutSidebar
 *
 * Moldura das rotas do aplicativo. Três casos, e só três:
 * 1. a página traz a própria moldura (portal do território, módulos públicos,
 *    detalhe e cadastro de empresa): aqui entra só a rolagem do documento;
 * 2. conversa aberta: tela inteira, sem topo nem abas;
 * 3. o resto (conta, avisos, mensagens, perfil público): topo do Achegue-se,
 *    conteúdo e barra de abas no celular.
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
import { MODULE_SLUGS } from "@/core/routing/utils/territoryUrls";
import { classifyTerritorialShellPath } from "@/core/routing/utils/territoryVivoShell";
import { AppPageHeader } from "./navigation/AppPageHeader";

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
  } = classifyTerritorialShellPath(pathname);
  const isBusinessRegistrationRoute = pathname === "/empresas/cadastrar";
  const isPublicModuleRoute = PUBLIC_MODULE_PATHS.has(
    pathname.replace(/\/+$/, ""),
  );
  const isAccountOverview = pathname === ACCOUNT_PATHS.home;
  const accountUsesSettingsShell = ACCOUNT_SETTINGS_SHELL_PATHS.has(pathname);
  const isConversationRoute =
    pathname.startsWith(`${MESSAGING_INBOX_PATH}/`) && pathSegments.length >= 3;

  if (isConversationRoute) {
    return (
      <div className="messaging-route-shell h-[100dvh] w-full overflow-hidden bg-territory-canvas">
        <Outlet />
      </div>
    );
  }

  const pageOwnsFrame =
    isBarePublicTerritorialRoute ||
    isTerritoryPortalModuleRoute ||
    isTerritoryBusinessDetailRoute ||
    isPublicModuleRoute ||
    isBusinessRegistrationRoute;

  // Em todos os casos a moldura é <div>: o <main> é da página, para nunca
  // aninhar marco nem duplicar o alvo do skip link.
  if (pageOwnsFrame) {
    return (
      <div className="min-h-[100dvh] w-full min-w-0 bg-territory-canvas">
        <TerritoryMismatchBanner />
        <Outlet />
      </div>
    );
  }

  const isMessagingInbox = pathname === MESSAGING_INBOX_PATH;
  const showBottomNav = !accountUsesSettingsShell || isAccountOverview;

  return (
    <>
      {accountUsesSettingsShell ? null : <AppPageHeader />}
      <div className="territory-vivo w-full">
        <div
          id={
            accountUsesSettingsShell || isMessagingInbox
              ? undefined
              : "main-content"
          }
          className={showBottomNav ? "territory-vivo-safe-bottom min-w-0" : "min-w-0"}
          tabIndex={accountUsesSettingsShell || isMessagingInbox ? undefined : -1}
        >
          <TerritoryMismatchBanner />
          <Outlet />
        </div>
      </div>
      {showBottomNav ? (
        <BottomNav
          prefetchRoute={prefetchRouteByHref}
          visibleModeIds={activeNavigationModeIds}
        />
      ) : null}
    </>
  );
}
