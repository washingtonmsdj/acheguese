import { EntityStatus } from "@/shared/types/enums";
import { lazy, Suspense, useMemo, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Navigation, Star } from "lucide-react";

import { BrandMark, PublicBrandHeader } from "@/app/components/navigation/PublicBrandHeader";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import {
  TERRITORY_MODULE_COPY,
  TerritorialModuleHero,
  buildTerritoryModuleNavItems,
} from "@/app/components/territorial";
import { useBusinessList } from "@/core/business/hooks/useBusinessList";
import { useBusinessUrls } from "@/core/business/hooks/useBusinessUrls";
import {
  getBusinessUrl,
  normalizeRealBusinessEntry,
  resolveLandingCardRating,
} from "@/app/features/business-landing/utils";
import { BusinessTile } from "@/core/business/components/BusinessTile";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { mapEntityProjection } from "@/core/maps/services/MapEntityProjectionService";
import type { MapMarker } from "@/core/maps/types/core";
import { getTerritoryHeroImage } from "@/shared/constants/territoryHeroAssets";

import "@/core/community-feed/styles/communityIdentity.css";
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

  const moduleNavItems = buildTerritoryModuleNavItems(urls);
  const { title: heroTitle, description: heroDescription } =
    activeView === "home"
      ? {
          title: territoryName,
          description:
            "Empresas, mapa, busca e o que está perto de você, em um só lugar.",
        }
      : TERRITORY_MODULE_COPY[activeView];

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    navigate(query ? `${urls.search}?q=${encodeURIComponent(query)}` : urls.search);
  };

  return (
    <div className={`pt-page pt-page-${activeView} community-scope`}>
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
          scopeLabel={scopeLabel}
          module={activeView}
          title={heroTitle}
          description={heroDescription}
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
            <section className="pt-home-businesses">
              <PanelHeading title="Empresas daqui" href={urls.business} label="Ver todas" />
              {businessesLoading ? (
                <div className="pt-business-preview-state" role="status">Carregando empresas…</div>
              ) : businessesError ? (
                <div className="pt-business-preview-empty" role="alert">
                  Não foi possível carregar empresas agora.
                </div>
              ) : businessPreview.length > 0 ? (
                <div className="pt-business-preview-grid">
                  {businessPreview.map((business) => {
                    const href = getBusinessUrl(
                      business,
                      businessUrls.canonical,
                    );
                    const cardRating = resolveLandingCardRating(business);

                    const cardContent = (
                      <>
                        <BusinessTile category={business.category} logoUrl={business.logoUrl} />
                        <div className="pt-business-preview-copy">
                          <h3>{business.name}</h3>
                          <p>
                            <span>{getBusinessCategoryLabel(business.category)}</span>
                            {business.isOpen === null ? null : (
                              <span className={business.isOpen ? "is-open" : undefined}>
                                {business.isOpen ? "Aberto agora" : "Fechado agora"}
                              </span>
                            )}
                          </p>
                        </div>
                        {business.rating > 0 ? (
                          <b><Star aria-hidden="true" /> {business.rating.toFixed(1).replace(".", ",")}</b>
                        ) : null}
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

            <section className="pt-home-map">
              <PanelHeading title="No mapa" href={urls.map} label="Abrir mapa" />
              <div className="pt-home-overview">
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
                <div className="pt-home-about">
                  <dl>
                    <div>
                      <dt>Cidade</dt>
                      <dd>{cityLabel}</dd>
                    </div>
                    {memberLabels.length > 0 ? (
                      <div>
                        <dt>Bairros</dt>
                        <dd>{memberLabels.join(", ")}</dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              </div>
            </section>

            <section className="pt-home-nearby">
              <h2>O que tem na sua volta?</h2>
              <p>Diga onde você está e veja primeiro o que fica mais perto.</p>
              <Link to={urls.nearby}><Navigation aria-hidden="true" /> Ver perto de mim</Link>
            </section>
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

function PanelHeading({ title, href, label }: { title: string; href: string; label: string }) {
  return (
    <div className="pt-panel-heading">
      <h2>{title}</h2>
      <Link to={href} aria-label={`${label}: ${title}`}>{label}</Link>
    </div>
  );
}
