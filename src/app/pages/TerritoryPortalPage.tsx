import { EntityStatus } from "@/shared/types/enums";
import { lazy, Suspense, useMemo, type ComponentType, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Home,
  Info,
  Map,
  MapPin,
  Navigation,
  Search,
  Star,
  Store,
  UsersRound,
} from "lucide-react";

import { BrandMark, PublicBrandHeader } from "@/app/components/navigation/PublicBrandHeader";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { TerritorialModuleHero, type TerritorialHeroBreadcrumb, type TerritoryModuleNavItem } from "@/app/components/territorial";
import { useBusinessList } from "@/core/business/hooks/useBusinessList";
import { useBusinessUrls } from "@/core/business/hooks/useBusinessUrls";
import {
  getBusinessUrl,
  normalizeRealBusinessEntry,
  resolveLandingCardRating,
} from "@/app/features/business-landing/utils";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { mapEntityProjection } from "@/core/maps/services/MapEntityProjectionService";
import type { MapMarker } from "@/core/maps/types/core";
import { getTerritoryHeroImage } from "@/shared/constants/territoryHeroAssets";

import "./TerritoryPortalPage.css";

const TerritoryMap = lazy(
  () => import("@/app/components/territory-vivo/TerritoryEntryMap"),
);
const TerritoryMapExperience = lazy(() => import("@/app/pages/MapaPage"));
const TerritoryBusinessExperience = lazy(
  () => import("@/app/pages/EmpresasLandingPage"),
);
const TerritoryNearbyExperience = lazy(() => import("@/app/pages/NearbyPage"));
const TerritorySearchExperience = lazy(() => import("@/app/pages/BuscaPage"));

export type TerritoryPortalView =
  | "home"
  | "map"
  | "business"
  | "nearby"
  | "search";

export interface TerritoryPortalUrls {
  home: string;
  business: string;
  map: string;
  nearby: string;
  search: string;
}

export interface TerritoryPortalPageProps {
  territoryName: string;
  /** Cidade do território, exibida como dado em "Sobre o território". */
  cityLabel: string;
  /** Território a que o sistema pertence, raiz da navegação. */
  scopeLabel: string;
  memberLabels: readonly string[];
  resolvedTerritory: ResolvedTerritory;
  activeMemberIds: string[];
  urls: TerritoryPortalUrls;
  activeView?: TerritoryPortalView;
}

export default function TerritoryPortalPage({
  territoryName,
  cityLabel,
  scopeLabel,
  memberLabels,
  resolvedTerritory,
  activeMemberIds,
  urls,
  activeView = "home",
}: TerritoryPortalPageProps) {
  const navigate = useNavigate();
  const businessUrls = useBusinessUrls(resolvedTerritory);
  const {
    businesses: territoryBusinesses,
    isLoading: businessesLoading,
    isError: businessesError,
  } = useBusinessList({
    enabled: activeView === "home",
    pageSize: 4,
    routeResolved: resolvedTerritory,
    activeMemberIds,
  });
  const businessPreview = useMemo(
    () => territoryBusinesses.slice(0, 4).map(normalizeRealBusinessEntry),
    [territoryBusinesses],
  );
  const businessMapMarkers = useMemo<MapMarker[]>(
    () => businessPreview.flatMap((business) => {
      const { lat, lng } = business.coords;
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 || lat > 90 ||
        lng < -180 || lng > 180 ||
        (lat === 0 && lng === 0)
      ) return [];

      // Nota do marcador só com par provado: média stale sem
      // avaliações não vira reputação no mapa (onda 343A).
      const cardRating = resolveLandingCardRating(business);
      const provenRating =
        cardRating.kind === "rated" ? cardRating.rating : undefined;

      const projected = mapEntityProjection.projectEntity(
        {
          id: business.id,
          name: business.name,
          latitude: lat,
          longitude: lng,
          status: EntityStatus.ACTIVE,
          category: business.category,
          rating: provenRating,
        },
        "business",
        { includeMetadata: true },
      );
      if (!projected) return [];

      return [{
        ...projected,
        url: getBusinessUrl(business, businessUrls.canonical) ?? undefined,
        metadata: {
          ...projected.metadata,
          category: getBusinessCategoryLabel(business.category),
          rating: provenRating,
          is_verified: business.is_verified,
        },
      }];
    }),
    [businessPreview, businessUrls.canonical],
  );
  const heroSlug =
    resolvedTerritory?.kind === "group"
      ? resolvedTerritory.group.slug
      : resolvedTerritory?.kind === "location"
        ? resolvedTerritory.location.geographic_path?.split("/").filter(Boolean).at(-1)
        : null;
  // Só slug com arquivo no manifesto vira hero territorial; territorio
  // sem hero proprio usa o generico em vez de pedir URL inexistente.
  const territoryHero = getTerritoryHeroImage(heroSlug);
  const heroImage =
    territoryHero?.src ?? "/images/home/achegue-se-community-hero-v1.webp";
  const heroImageSrcSet =
    territoryHero?.srcSet ??
    "/images/home/achegue-se-community-hero-v1-768.webp 768w, /images/home/achegue-se-community-hero-v1.webp 1536w";
  const activeViewLabel = {
    home: territoryName,
    map: `Mapa de ${territoryName}`,
    business: `Empresas de ${territoryName}`,
    nearby: `Perto de mim em ${territoryName}`,
    search: `Busca em ${territoryName}`,
  }[activeView];

  const moduleNavItems: readonly TerritoryModuleNavItem[] = [
    {
      id: "home",
      label: "Visão geral",
      description: "Sobre o território",
      href: urls.home,
      icon: Home,
    },
    {
      id: "map",
      label: "Mapa",
      description: "Explorar o território",
      href: urls.map,
      icon: Map,
    },
    {
      id: "business",
      label: "Empresas",
      description: "Comércio e negócios",
      href: urls.business,
      icon: Store,
    },
    {
      id: "nearby",
      label: "Perto de mim",
      description: "Ver o que está perto",
      href: urls.nearby,
      icon: Navigation,
    },
    {
      id: "search",
      label: "Busca",
      description: "Procurar no território",
      href: urls.search,
      icon: Search,
    },
  ];

  const heroBreadcrumbs: readonly TerritorialHeroBreadcrumb[] = [
    { label: scopeLabel, icon: Home },
    ...(territoryName === scopeLabel ? [] : [{ label: territoryName }]),
    ...(activeView === "business" ? [{ label: "Empresas" }] : []),
    ...(activeView === "nearby" ? [{ label: "Perto de mim" }] : []),
    ...(activeView === "map" ? [{ label: "Mapa" }] : []),
    ...(activeView === "search" ? [{ label: "Busca" }] : []),
  ];

  const heroTitle = {
    home: territoryName,
    business: "Empresas",
    nearby: "Perto de mim",
    map: "Mapa",
    search: "Busca",
  }[activeView];
  const heroDescription = activeView === "business"
    ? "Comércio, serviços e negócios locais, em um só lugar."
    : activeView === "nearby"
      ? "Encontre comércios, serviços e lugares próximos de você."
      : activeView === "map"
        ? "Explore ruas, lugares e pontos importantes do território."
        : activeView === "search"
          ? "Encontre empresas, serviços e lugares do território."
          : "Empresas, mapa, busca e o que está perto de você, em um só lugar.";
  const heroIcon = activeView === "business"
    ? Store
    : activeView === "nearby"
      ? Navigation
      : activeView === "map"
        ? Map
        : activeView === "search"
          ? Search
          : undefined;

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    navigate(query ? `${urls.search}?q=${encodeURIComponent(query)}` : urls.search);
  };

  return (
    <div className={`pt-page${activeView === "home" ? " pt-page-home" : ""}`}>
      {/* Sem <Helmet> aqui de proposito: esta pagina so renderiza
          dentro do TerritorialLayout, onde o TerritorialSEO
          (buildTerritorialMetadata, o SSOT) e o dono unico do head de
          todas as views do portal. Um Helmet interno vencia o titulo do
          SSOT nas views mapa/perto-de-mim e deixava a superficie com
          duas fontes de verdade pro <head> (provado em runtime, SEO
          onda 27 — mesma classe das ondas 24 e 26). */}

      <PublicBrandHeader urls={urls} scopeLabel={scopeLabel} onSearchSubmit={handleSearchSubmit} />

      <main id="pt-content" tabIndex={-1} data-skip-target>
        <TerritorialModuleHero
          territory={territoryName}
          module={activeView}
          activeModule={activeView}
          eyebrow={undefined}
          icon={heroIcon}
          iconPlacement="title"
          title={heroTitle}
          description={heroDescription}
          breadcrumbs={heroBreadcrumbs}
          backgroundImage={heroImage}
          backgroundImageSrcSet={heroImageSrcSet}
          navItems={moduleNavItems}
        />

        {activeView !== "home" ? (
          <section
            className="pt-module-view"
            aria-label={activeViewLabel}
          >
            <Suspense
              fallback={<div className="pt-module-loading">Carregando conteúdo…</div>}
            >
              {activeView === "map" ? (
                <TerritoryMapExperience
                  embedded
                  resolved={resolvedTerritory}
                  activeMemberIds={activeMemberIds}
                />
              ) : null}
              {activeView === "business" ? (
                <TerritoryBusinessExperience embedded />
              ) : null}
              {activeView === "nearby" ? (
                <TerritoryNearbyExperience embedded />
              ) : null}
              {activeView === "search" ? (
                <TerritorySearchExperience embedded />
              ) : null}
            </Suspense>
          </section>
        ) : (
          <div className="pt-container pt-home-dashboard">
            <div className="pt-home-overview">
              <section className="pt-panel pt-home-map">
                <PanelHeading
                  icon={Map}
                  title="Mapa do território"
                  description="Explore empresas e pontos úteis dentro do território."
                  href={urls.map}
                  label="Abrir mapa"
                />
                <div className="pt-map-shell">
                  <Suspense
                    fallback={<div className="pt-map-loading">Carregando mapa…</div>}
                  >
                    <TerritoryMap
                      city={null}
                      resolvedTerritory={resolvedTerritory}
                      label={territoryName}
                      markers={businessMapMarkers}
                      showTerritoryReference
                    />
                  </Suspense>
                </div>
              </section>

              <aside className="pt-panel pt-home-about">
                <PanelHeading icon={Info} title="Sobre o território" />
                <dl>
                  <div>
                    <dt><MapPin /> Localização</dt>
                    <dd>{cityLabel}</dd>
                  </div>
                  {memberLabels.length > 0 ? (
                    <div>
                      <dt><UsersRound /> Áreas do território</dt>
                      <dd>{memberLabels.join(", ")}</dd>
                    </div>
                  ) : null}
                </dl>
              </aside>
            </div>

            <section className="pt-panel pt-home-businesses">
              <PanelHeading
                icon={Store}
                title="Empresas no território"
                description="Conheça negócios e serviços disponíveis nesta região."
                href={urls.business}
                label="Ver todas as empresas"
                mobileLabel="Ver todas"
              />

              {businessesLoading ? (
                <div className="pt-business-preview-state">Carregando empresas…</div>
              ) : businessesError ? (
                <div className="pt-business-preview-empty">
                  Não foi possível carregar empresas agora.
                </div>
              ) : businessPreview.length > 0 ? (
                <div className="pt-business-preview-grid">
                  {businessPreview.map((business) => {
                    const href = getBusinessUrl(
                      business,
                      businessUrls.canonical,
                    );
                    const status =
                      business.isOpen === null
                        ? "Horário não informado"
                        : business.isOpen
                          ? "Aberto agora"
                          : "Fechado agora";
                    const cardRating = resolveLandingCardRating(business);

                    const cardContent = (
                      <>
                        <div className="pt-business-preview-media">
                          <span aria-hidden="true"><Store /></span>
                          {business.logoUrl ? (
                            <img
                              src={business.logoUrl}
                              alt=""
                              loading="lazy"
                              onError={(event) => { event.currentTarget.hidden = true; }}
                            />
                          ) : null}
                        </div>
                        <div className="pt-business-preview-copy">
                          <small>{getBusinessCategoryLabel(business.category)}</small>
                          <h3>{business.name}</h3>
                          <p><MapPin /> {territoryName}</p>
                          <div>
                            <span className={business.isOpen ? "is-open" : ""}>{status}</span>
                            {cardRating.kind === "rated" ? (
                              <b>
                                <Star /> {cardRating.rating.toFixed(1).replace(".", ",")}
                                {" "}({cardRating.reviews})
                              </b>
                            ) : cardRating.kind === "count-only" ? (
                              <span>
                                {cardRating.reviews}{" "}
                                {cardRating.reviews === 1 ? "avaliação" : "avaliações"}
                              </span>
                            ) : cardRating.kind === "unknown" ? (
                              <span>Avaliações indisponíveis</span>
                            ) : null}
                          </div>
                        </div>
                      </>
                    );

                    // Sem URL canônica provada o card continua visível,
                    // mas não promete destino: nada de cair na lista.
                    return href ? (
                      <Link className="pt-business-preview-card" to={href} key={business.id}>
                        {cardContent}
                      </Link>
                    ) : (
                      <article className="pt-business-preview-card" key={business.id}>
                        {cardContent}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="pt-business-preview-empty">
                  Ainda não há empresas publicadas neste território.
                </div>
              )}
            </section>

            <div className="pt-home-actions">
              <section className="pt-panel pt-home-nearby">
                <Navigation />
                <div>
                  <h2>Descubra o que está perto de você</h2>
                  <p>Informe sua localização para encontrar lugares próximos de verdade.</p>
                  <Link to={urls.nearby}>Abrir Perto de mim <ArrowRight /></Link>
                </div>
              </section>

              <section className="pt-panel pt-home-search-cta">
                <Search />
                <div>
                  <h2>O que você procura?</h2>
                  <p>Busque empresas, serviços e lugares neste território.</p>
                  <form action={urls.search} onSubmit={handleSearchSubmit}>
                    <Search />
                    <input name="q" aria-label="Buscar neste território" placeholder="Buscar neste território..." />
                    <button type="submit" aria-label="Buscar neste território"><span>Buscar</span><ArrowRight /></button>
                  </form>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      <footer className="pt-footer">
        <div className="pt-container pt-footer-inner">
          <Link className="pt-brand" to="/">
            <BrandMark />
            <strong>achegue-se</strong>
          </Link>
          <p>
            Informação local para quem vive, trabalha e circula pelo território.
          </p>
          <nav aria-label="Links institucionais">
            <Link to="/como-funciona">Como funciona</Link>
            <Link to="/sobre">Sobre</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function PanelHeading({
  icon: Icon,
  title,
  description,
  href,
  label,
  mobileLabel,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  href?: string;
  label?: string;
  mobileLabel?: string;
}) {
  return (
    <div className="pt-panel-heading">
      <div>
        <Icon />
        <span>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </span>
      </div>
      {href ? (
        <Link to={href} aria-label={label}>
          <span className={mobileLabel ? "pt-panel-link-desktop" : undefined}>{label}</span>
          {mobileLabel ? <span className="pt-panel-link-mobile">{mobileLabel}</span> : null}
          <ArrowRight aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}