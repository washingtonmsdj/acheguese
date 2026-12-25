import type { FormEvent, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { PublicBrandHeader } from "@/app/components/navigation/PublicBrandHeader";
import { ACCOUNT_PATHS } from "@/core/routing/config/account";
import { LAUNCH_URLS, TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { useSessionContext } from "@/core/session";
import { TerritorialModuleHero } from "./TerritorialModuleHero";
import {
  TERRITORY_MODULE_COPY,
  buildTerritoryModuleNavItems,
  type TerritoryModuleView,
} from "./territoryModuleViews";
import "@/core/community-feed/styles/communityIdentity.css";
import "@/app/pages/TerritoryPortalPage.css";

/** Território no ar: é para ele que as abas levam enquanto a cidade não tem portal. */
const LAUNCH_MODULE_URLS = {
  home: LAUNCH_URLS.portal,
  business: LAUNCH_URLS.business,
  map: LAUNCH_URLS.map,
  nearby: LAUNCH_URLS.nearby,
  search: LAUNCH_URLS.search,
};
const NAV_ITEMS = buildTerritoryModuleNavItems(LAUNCH_MODULE_URLS);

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
  const navigate = useNavigate();
  const { user } = useSessionContext();

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    navigate(
      query
        ? `${LAUNCH_URLS.search}?q=${encodeURIComponent(query)}`
        : LAUNCH_URLS.search,
    );
  };

  return (
    <div className={`pt-page pt-page-${view} community-scope`}>
      <PublicBrandHeader
        urls={LAUNCH_MODULE_URLS}
        accountHref={user ? ACCOUNT_PATHS.home : undefined}
        onSearchSubmit={submitSearch}
      />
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
