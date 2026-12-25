import type { ReactNode } from "react";
import { AppPageHeader } from "@/app/components/navigation/AppPageHeader";
import { LAUNCH_URLS, TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { TerritorialModuleHero } from "./TerritorialModuleHero";
import {
  TERRITORY_MODULE_COPY,
  buildTerritoryModuleNavItems,
  type TerritoryModuleView,
} from "./territoryModuleViews";
import "@/core/community-feed/styles/communityIdentity.css";
import "@/app/pages/TerritoryPortalPage.css";

/** Território no ar: é para ele que as abas levam enquanto a cidade não tem portal. */
const NAV_ITEMS = buildTerritoryModuleNavItems({
  home: LAUNCH_URLS.portal,
  business: LAUNCH_URLS.business,
  map: LAUNCH_URLS.map,
  nearby: LAUNCH_URLS.nearby,
  search: LAUNCH_URLS.search,
});

/**
 * Moldura de /empresas, /mapa, /perto-de-mim e /busca: a mesma cara do portal
 * do território, para a pessoa não sentir que trocou de site.
 */
export function PublicModuleFrame({
  view,
  children,
}: {
  view: TerritoryModuleView;
  children: ReactNode;
}) {
  return (
    <div className={`pt-page pt-page-${view} community-scope`}>
      <AppPageHeader />
      <main id="main-content" tabIndex={-1}>
        <TerritorialModuleHero
          territory={TERRITORY_CONFIG.launch.community.name}
          module={view}
          {...TERRITORY_MODULE_COPY[view]}
          navItems={NAV_ITEMS}
        />
        <section className="pt-module-view" aria-label={TERRITORY_MODULE_COPY[view].title}>
          {children}
        </section>
      </main>
    </div>
  );
}
