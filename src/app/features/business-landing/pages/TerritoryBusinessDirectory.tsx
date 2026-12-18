import { lazy, Suspense, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { formatBusinessResultCountLabel } from "../utils/presentation";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Bookmark,
  ChevronDown,
  Grid2X2,
  Info,
  List,
  MapPin,
  Menu,
  Navigation,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Store,
  X,
} from "lucide-react";

import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import type {
  Business,
  BusinessSortOption,
  Category,
  QuickFilter,
} from "@/app/features/business-landing/sections/types";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import {
  BUSINESS_SORT_OPTIONS,
  isBusinessSortOption,
} from "@/app/features/business-landing/utils/businessSortOptions";
import { formatDistanceLabel, hasProvenDistance } from "../utils/presentation";
import { resolveLandingCardRating } from "@/app/features/business-landing/utils/presentation";

import "./TerritoryBusinessDirectory.css";
import "./TerritoryBusinessView.css";

const TerritoryMap = lazy(
  () => import("@/app/components/territory-vivo/TerritoryEntryMap"),
);

interface TerritoryBusinessDirectoryProps {
  territoryName: string;
  resolvedTerritory?: ResolvedTerritory | null;
  businesses: readonly Business[];
  categories: readonly Category[];
  quickFilters: readonly QuickFilter[];
  activeCategory: string;
  activeFilters: readonly string[];
  searchQuery: string;
  sortBy: BusinessSortOption;
  /** Total provado ou "—" (desconhecido); nunca o tamanho da página filtrada. */
  totalCountLabel?: string;
  /** Estado de favorito provado por empresa; `null` = leitura desconhecida. */
  savedStateFor: (businessDataId: string | undefined) => boolean | null;
  isLoading: boolean;
  isError: boolean;
  hasNextPage?: boolean;
  createHref: string;
  mapHref: string;
  nearbyHref: string;
  onSearchChange: (value: string) => void;
  onSelectCategory: (value: string) => void;
  onToggleFilter: (value: string) => void;
  onSortChange: (value: BusinessSortOption) => void;
  onOpenBusiness: (business: Business) => void;
  onToggleSave: (id: string, event: MouseEvent) => void;
}

function BusinessDirectoryCard({
  business,
  territoryName,
  index,
  isSaved,
  onOpen,
  onToggleSave,
}: {
  business: Business;
  territoryName: string;
  index: number;
  isSaved: boolean | null;
  onOpen: () => void;
  onToggleSave: (id: string, event: MouseEvent) => void;
}) {
  // Favorito só pelo business_data_id canônico: sem ele, não oferece
  // salvar (alternar pelo id errado gravaria favorito de outra entidade).
  const favoriteId = business.business_data_id?.trim() || undefined;
  const cardRating = resolveLandingCardRating(business);
  const status =
    business.isOpen === null
      ? "Horário não informado"
      : business.isOpen
        ? "Aberto agora"
        : "Fechado agora";
  const distanceLabel = formatDistanceLabel(business);
  const statusTone =
    business.isOpen === null
      ? "is-unknown"
      : business.isOpen
        ? "is-open"
        : "is-closed";

  return (
    <article className="tbd-card">
      <button className="tbd-card-main" type="button" onClick={onOpen}>
        <div className={`tbd-card-cover tbd-cover-${index % 4}`}>
          <BusinessDirectoryImage business={business} />
          <small className={business.isOpen ? "is-open" : ""}>{status}</small>
        </div>

        <div className="tbd-card-body">
          <p className="tbd-card-kicker">{getBusinessCategoryLabel(business.category)}</p>
          <h3>
            {business.name}
            {business.is_verified ? <BadgeCheck aria-label="Empresa verificada" /> : null}
          </h3>
          <p className="tbd-card-location">
            {distanceLabel ?? territoryName}
          </p>

          <div className="tbd-card-meta">
            <span className={`tbd-card-status ${statusTone}`}>{status}</span>
            {cardRating.kind === "rated" ? (
              <span className="tbd-rating">
                <Star /> {cardRating.rating.toFixed(1).replace(".", ",")}
                <small>({cardRating.reviews})</small>
              </span>
            ) : cardRating.kind === "count-only" ? (
              <span className="tbd-no-rating">
                {cardRating.reviews} {cardRating.reviews === 1 ? "avaliação" : "avaliações"}
              </span>
            ) : cardRating.kind === "unknown" ? (
              <span className="tbd-no-rating">Avaliações indisponíveis</span>
            ) : (
              <span className="tbd-no-rating">Sem avaliações</span>
            )}
          </div>
        </div>
      </button>

      {favoriteId ? (
        <button
          className={`tbd-save ${isSaved ? "is-saved" : ""}`}
          type="button"
          aria-label={
            isSaved === null
              ? `Favorito de ${business.name} indisponível no momento; toque para tentar novamente`
              : isSaved
                ? `Remover ${business.name} dos salvos`
                : `Salvar ${business.name}`
          }
          aria-pressed={isSaved ?? undefined}
          onClick={(event) => onToggleSave(favoriteId, event)}
        >
          <Bookmark />
        </button>
      ) : null}
    </article>
  );
}

function BusinessDirectoryImage({ business }: { business: Business }) {
  const [imageFailed, setImageFailed] = useState(false);

  if (!business.logoUrl || imageFailed) {
    return (
      <span className="tbd-card-fallback" aria-hidden="true">
        <Store />
      </span>
    );
  }

  return (
    <img
      src={business.logoUrl}
      alt=""
      loading="lazy"
      onError={() => setImageFailed(true)}
    />
  );
}

export function TerritoryBusinessDirectory({
  territoryName,
  resolvedTerritory,
  businesses,
  categories,
  quickFilters,
  activeCategory,
  activeFilters,
  searchQuery,
  sortBy,
  totalCountLabel,
  savedStateFor,
  isLoading,
  isError,
  hasNextPage,
  createHref,
  mapHref,
  nearbyHref,
  onSearchChange,
  onSelectCategory,
  onToggleFilter,
  onSortChange,
  onOpenBusiness,
  onToggleSave,
}: TerritoryBusinessDirectoryProps) {
  const [resultView, setResultView] = useState<'list' | 'grid'>(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 761px)').matches ? 'grid' : 'list',
  );
  const hasActiveFilters = activeCategory !== "all" || activeFilters.length > 0;
  // Mesma prova do card e da ordenação: sem distância provada não há
  // seção de proximidade nem opção de distância selecionável.
  const hasNearbyData = hasProvenDistance(businesses);

  return (
    <div className="tbd-page">
      <div className="tbd-layout">
        <aside className="tbd-categories" aria-labelledby="tbd-categories-title">
          <div className="tbd-categories-heading">
            <h2 id="tbd-categories-title"><Grid2X2 /> Categorias</h2>
            <button type="button" onClick={() => onSelectCategory("all")}>Ver todos</button>
          </div>
          <div className="tbd-category-list">
            <button
              type="button"
              className={activeCategory === "all" ? "is-active" : ""}
              aria-pressed={activeCategory === "all"}
              onClick={() => onSelectCategory("all")}
            >
              <Grid2X2 />
              <span>Todas</span>
              <small>{totalCountLabel ?? "—"}</small>
            </button>
            {categories.map(({ icon: Icon, ...category }) => (
              <button
                type="button"
                className={activeCategory === category.slug ? "is-active" : ""}
                aria-pressed={activeCategory === category.slug}
                onClick={() => onSelectCategory(category.slug)}
                key={category.slug}
              >
                <Icon />
                <span>{category.label}</span>
                <small>{category.count ?? "—"}</small>
              </button>
            ))}
          </div>
        </aside>

        <main className="tbd-catalog" aria-labelledby="tbd-results-title">
          <div className="tbd-search-row">
            <label className="tbd-search">
              <Search />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Buscar empresas, serviços ou produtos..."
                aria-label="Buscar empresas no território"
              />
            </label>
            <label className="tbd-sort tbd-sort-top">
              <Menu />
              <span className="sr-only">Ordenar empresas</span>
              <select
                id="tbd-sort-top-select"
                value={sortBy}
                onChange={(event) => {
                    if (isBusinessSortOption(event.target.value)) {
                      onSortChange(event.target.value);
                    }
                  }}
                aria-label="Ordenar empresas"
              >
                {BUSINESS_SORT_OPTIONS.map((option) => (
                  <option
                    value={option.value}
                    key={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <details className="tbd-filter-menu">
              <summary aria-label="Todos os filtros"><Menu /></summary>
              <div className="tbd-filter-menu-panel">
                <strong>Todos os filtros</strong>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    className="tbd-filter-menu-clear"
                    onClick={() => {
                      onSelectCategory("all");
                      activeFilters.forEach((filterId) => onToggleFilter(filterId));
                    }}
                  >
                    Limpar filtros
                  </button>
                ) : null}
                {quickFilters.map(({ icon: Icon, ...filter }) => (
                  <button
                    type="button"
                    className={activeFilters.includes(filter.id) ? "is-active" : ""}
                    onClick={() => onToggleFilter(filter.id)}
                    aria-pressed={activeFilters.includes(filter.id)}
                    key={`menu-${filter.id}`}
                  >
                    <Icon /> {filter.label}
                  </button>
                ))}
              </div>
            </details>
          </div>

          <div className="tbd-filter-row" aria-label="Filtros rápidos">
            <details className="tbd-sort-inline">
              <summary aria-label="Ordenar empresas">
                <SlidersHorizontal />
                <span>{BUSINESS_SORT_OPTIONS.find((option) => option.value === sortBy)?.label}</span>
                <ChevronDown />
              </summary>
              <div className="tbd-sort-menu">
                {BUSINESS_SORT_OPTIONS.map((option) => (
                  <button
                    type="button"
                    className={sortBy === option.value ? "is-active" : ""}
                    onClick={(event) => {
                      onSortChange(option.value);
                      event.currentTarget.closest("details")?.removeAttribute("open");
                    }}
                    key={option.value}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </details>
            <button
              type="button"
              className={`tbd-filter-all ${hasActiveFilters ? "is-active" : ""}`}
              onClick={() => {
                onSelectCategory("all");
                activeFilters.forEach((filterId) => onToggleFilter(filterId));
              }}
            >
              {hasActiveFilters ? <X /> : <SlidersHorizontal />}
              {hasActiveFilters ? "Limpar filtros" : "Todos os filtros"}
            </button>
            {quickFilters.map(({ icon: Icon, ...filter }) => (
              <button
                type="button"
                className={`${activeFilters.includes(filter.id) ? "is-active" : ""} ${filter.id === "verified" ? "tbd-filter-verified" : ""}`.trim()}
                onClick={() => onToggleFilter(filter.id)}
                aria-pressed={activeFilters.includes(filter.id)}
                key={filter.id}
              >
                <Icon /> {filter.label}
              </button>
            ))}
          </div>

          <div className="tbd-results-heading">
            <h2 id="tbd-results-title">
              {isLoading || isError
                ? "Empresas"
                : formatBusinessResultCountLabel({
                    count: businesses.length,
                    hasNextPage,
                  })}
            </h2>
            <Link to={mapHref}><MapPin /> Ver no mapa</Link>
          </div>

          <div className="tbd-view-switch" role="group" aria-label="Formato dos resultados">
            <button type="button" aria-pressed={resultView === 'list'} aria-controls="territory-business-results" onClick={() => setResultView('list')}><List aria-hidden="true" /> Lista</button>
            <button type="button" aria-pressed={resultView === 'grid'} aria-controls="territory-business-results" onClick={() => setResultView('grid')}><Grid2X2 aria-hidden="true" /> Grade</button>
          </div>

          {isLoading ? <div className="tbd-state" role="status">Carregando empresas…</div> : null}

          {isError && !isLoading ? (
            <div className="tbd-state is-error">
              <AlertCircle />
              <strong>Não foi possível carregar as empresas agora.</strong>
              <span>Tente novamente em alguns instantes.</span>
            </div>
          ) : null}

          {!isLoading && !isError && businesses.length === 0 ? (
            <div className="tbd-state">
              <Store />
              <strong>Nenhuma empresa encontrada.</strong>
              <span>Tente outra categoria ou remova algum filtro.</span>
            </div>
          ) : null}

          {!isLoading && !isError && businesses.length > 0 ? (
            <div id="territory-business-results" className="tbd-grid" data-view={resultView}>
              {businesses.map((business, index) => (
                <BusinessDirectoryCard
                  key={business.id}
                  business={business}
                  territoryName={territoryName}
                  index={index}
                  isSaved={savedStateFor(business.business_data_id)}
                  onOpen={() => onOpenBusiness(business)}
                  onToggleSave={onToggleSave}
                />
              ))}
            </div>
          ) : null}
        </main>

        <aside className="tbd-context" aria-label="Contexto do território">
          <section className="tbd-context-card tbd-map-card">
            <header>
              <h2><Info /> Empresas no mapa</h2>
              <Link to={mapHref}>Ver mapa completo <ArrowRight /></Link>
            </header>
            <div className="tbd-map-preview">
              {resolvedTerritory ? (
                <Suspense fallback={<span>Carregando mapa…</span>}>
                  <TerritoryMap
                    city={null}
                    resolvedTerritory={resolvedTerritory}
                    label={territoryName}
                  />
                </Suspense>
              ) : (
                <span>Mapa indisponível</span>
              )}
            </div>
          </section>

          {hasNearbyData ? <section className="tbd-context-card tbd-nearby-card">
            <header>
              <div>
                <h2><Navigation /> Perto de você</h2>
                <p>Empresas e serviços próximos da sua localização.</p>
              </div>
              <Link to={nearbyHref}>Ver todos <ArrowRight /></Link>
            </header>
            <div className="tbd-nearby-list">
              {categories.slice(0, 5).map(({ icon: Icon, ...category }) => (
                <Link to={nearbyHref} key={category.slug}>
                  <Icon />
                  <strong>{category.label}</strong>
                  <small>{category.count && category.count !== "—" ? `${category.count} próximos` : "Próximos"}</small>
                </Link>
              ))}
            </div>
          </section> : null}

          <section className="tbd-context-card tbd-register-card">
            <Store />
            <div>
              <h2>Tem um negócio aqui?</h2>
              <p>Cadastre sua empresa e seja encontrado por quem está por perto.</p>
              <Link to={createHref}>Cadastrar agora <Plus /></Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

export default TerritoryBusinessDirectory;
