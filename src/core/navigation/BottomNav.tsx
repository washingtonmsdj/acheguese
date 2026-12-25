/**
 * BottomNav
 *
 * Barra de abas do celular nas telas com moldura (conta, avisos, mensagens,
 * Central). O core não conhece lifecycle de produto: mostra só os modos que a
 * camada de composição autorizou.
 */

import { useMemo, useSyncExternalStore } from "react";
import { Link, useLocation as useRouterLocation } from "react-router-dom";
import { usePublicBrowsingCity } from "@/core/location/hooks/usePublicBrowsingCity";
import {
  buildTerritoryNavigationModes,
  isTerritoryNavigationModeActive,
  type TerritoryNavigationModeId,
} from "@/core/navigation/territoryNavigationModes";
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import {
  lastTerritoryStore,
  type LastTerritory,
} from "@/core/routing/stores/LastTerritoryStore";
import { useSessionContext } from "@/core/session";
import { cn } from "@/shared/utils/cn";

interface BottomNavProps {
  prefetchRoute?: (href: string) => void;
  visibleModeIds?: readonly TerritoryNavigationModeId[];
}

const noopPrefetch = () => undefined;

export function BottomNav({
  prefetchRoute = noopPrefetch,
  visibleModeIds,
}: BottomNavProps) {
  const { pathname } = useRouterLocation();
  const { active } = usePublicBrowsingCity();
  const { user } = useSessionContext();
  const lastTerritory = useSyncExternalStore<LastTerritory | null>(
    (listener) => lastTerritoryStore.subscribe(listener),
    () => lastTerritoryStore.get(),
    () => null,
  );
  const visibleModeIdSet = useMemo(
    () => (visibleModeIds ? new Set(visibleModeIds) : null),
    [visibleModeIds],
  );

  if (pathname === "/") return null;

  const mainTabs = buildTerritoryNavigationModes({
    pathname,
    fallback: active,
    fallbackBaseUrl:
      lastTerritory?.baseUrl ?? TERRITORY_CONFIG.launch.community.path,
    authenticated: Boolean(user),
  }).filter((tab) => !visibleModeIdSet || visibleModeIdSet.has(tab.id));

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-[100] border-t border-territory-border bg-territory-surface safe-area-bottom md:hidden"
      aria-label="Navegação principal mobile"
    >
      <div className="mx-auto flex h-[4.25rem] max-w-lg items-stretch">
        {mainTabs.map((tab) => {
          const Icon = tab.icon;
          const activeTab = isTerritoryNavigationModeActive(pathname, tab);
          return (
            <Link
              key={`${tab.label}:${tab.href}`}
              to={tab.href}
              onMouseEnter={() => prefetchRoute(tab.href)}
              onFocus={() => prefetchRoute(tab.href)}
              onTouchStart={() => prefetchRoute(tab.href)}
              className={cn(
                "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium text-territory-muted-strong",
                activeTab &&
                  "font-semibold text-territory-brand before:absolute before:inset-x-[30%] before:top-0 before:h-[3px] before:rounded-b-sm before:bg-territory-brand",
              )}
              aria-label={tab.label}
              aria-current={activeTab ? "page" : undefined}
              data-bottom-nav-item={tab.label.toLocaleLowerCase("pt-BR")}
            >
              <Icon className="h-[1.375rem] w-[1.375rem]" aria-hidden="true" />
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
