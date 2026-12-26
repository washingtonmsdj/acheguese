import type { MouseEvent } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, Bookmark, ChevronDown, ChevronRight, Map, Search, Star, X } from "lucide-react";

import type {
  Business,
  BusinessSortOption,
  Category,
  QuickFilter,
} from "@/app/features/business-landing/sections/types";
import { BusinessTile } from "@/core/business/components/BusinessTile";
import { getBusinessCategoryLabel } from "@/shared/taxonomy/businessCategories";
import { getBusinessCategorySubject } from "@/shared/taxonomy/businessCategoryIdentity";
import {
  BUSINESS_SORT_OPTIONS,
  isBusinessSortOption,
} from "@/app/features/business-landing/utils/businessSortOptions";
import {
  formatBusinessResultCountLabel,
  formatDistanceLabel,
  resolveLandingCardRating,
} from "@/app/features/business-landing/utils/presentation";

import "@/core/community-feed/styles/communityIdentity.css";
import "./TerritoryBusinessDirectory.css";


interface TerritoryBusinessDirectoryProps {
  businesses: readonly Business[];
  categories: readonly Category[];
  quickFilters: readonly QuickFilter[];
  activeCategory: string;
  activeFilters: readonly string[];
  searchQuery: string;
  sortBy: BusinessSortOption;
  /** Estado de favorito provado por empresa; `null` = leitura desconhecida. */
  savedStateFor: (businessDataId: string | undefined) => boolean | null;
  isLoading: boolean;
  isError: boolean;
  hasNextPage?: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  createHref: string;
  /** Guia do bairro: comércios conferidos que ainda não têm página própria. */
  guideHref: string;
  mapHref: string;
  onSearchChange: (value: string) => void;
  onSelectCategory: (value: string) => void;
  onToggleFilter: (value: string) => void;
  onSortChange: (value: BusinessSortOption) => void;
  onOpenBusiness: (business: Business) => void;
  onToggleSave: (id: string, event: MouseEvent) => void;
}

function BusinessDirectoryRow({
  business,
  isSaved,
  onOpen,
  onToggleSave,
}: {
  business: Business;
  isSaved: boolean | null;
  onOpen: () => void;
  onToggleSave: (id: string, event: MouseEvent) => void;
}) {
  // Favorito só pelo business_data_id canônico: sem ele, não oferece
  // salvar (alternar pelo id errado gravaria favorito de outra entidade).
  const favoriteId = business.business_data_id?.trim() || undefined;
  const cardRating = resolveLandingCardRating(business);
  const distanceLabel = formatDistanceLabel(business);

  return (
    <li className="tbd-row">
      <button className="tbd-row-main" type="button" onClick={onOpen}>
        <BusinessTile category={business.category} logoUrl={business.logoUrl} />
        <span className="tbd-row-copy">
          <strong>
            {business.name}
            {business.is_verified ? (
              <BadgeCheck role="img" aria-label="Empresa verificada" />
            ) : null}
          </strong>
          <span>
            {getBusinessCategoryLabel(business.category)}
            {distanceLabel ? `, ${distanceLabel}` : null}
          </span>
          {/* Só o que se sabe: sem horário ou sem nota, a linha não aparece. */}
          {business.isOpen !== null || cardRating.kind === "rated" ? (
            <span className="tbd-row-meta">
              {business.isOpen === null ? null : (
                <span className={business.isOpen ? "is-open" : undefined}>
                  {business.isOpen ? "Aberto agora" : "Fechado agora"}
                </span>
              )}
              {cardRating.kind === "rated" ? (
                <span className="tbd-rating">
                  <Star aria-hidden="true" /> {cardRating.rating.toFixed(1).replace(".", ",")}
                  <small>({cardRating.reviews})</small>
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
      </button>
      {favoriteId ? (
        <button
          className="tbd-save"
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
          <Bookmark aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}

export function TerritoryBusinessDirectory({
  businesses,
  categories,
  quickFilters,
  activeCategory,
  activeFilters,
  searchQuery,
  sortBy,
  savedStateFor,
  isLoading,
  isError,
  hasNextPage,
  isLoadingMore,
  onLoadMore,
  createHref,
  guideHref,
  mapHref,
  onSearchChange,
  onSelectCategory,
  onToggleFilter,
  onSortChange,
  onOpenBusiness,
  onToggleSave,
}: TerritoryBusinessDirectoryProps) {
  const isNarrowed =
    activeCategory !== "all" || activeFilters.length > 0 || searchQuery.trim() !== "";
  const clearAll = () => {
    onSelectCategory("all");
    onSearchChange("");
    activeFilters.forEach((filterId) => onToggleFilter(filterId));
  };

  return (
    <div className="tbd-page community-scope">
      <label className="tbd-search">
        <Search aria-hidden="true" />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Buscar empresa ou serviço"
          aria-label="Buscar empresas no território"
        />
        {searchQuery ? (
          <button type="button" onClick={() => onSearchChange("")} aria-label="Limpar busca">
            <X aria-hidden="true" />
          </button>
        ) : null}
      </label>

      <div className="tbd-categories" role="group" aria-label="Categorias">
        {categories.map(({ icon: Icon, ...category }) => {
          const isActive = activeCategory === category.slug;
          return (
            <button
              type="button"
              className="tbd-category community-type"
              data-subject={getBusinessCategorySubject(category.slug)}
              aria-pressed={isActive}
              onClick={() => onSelectCategory(isActive ? "all" : category.slug)}
              key={category.slug}
            >
              <span aria-hidden="true"><Icon /></span>
              {category.label}
            </button>
          );
        })}
      </div>

      <div className="tbd-filters" role="group" aria-label="Filtros">
        <label className="tbd-sort">
          <span className="sr-only">Ordenar empresas</span>
          <select
            value={sortBy}
            onChange={(event) => {
              const { value } = event.target;
              if (isBusinessSortOption(value)) onSortChange(value);
            }}
          >
            {BUSINESS_SORT_OPTIONS.map((option) => (
              <option value={option.value} key={option.value}>{option.label}</option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" />
        </label>
        {quickFilters.map(({ icon: Icon, ...filter }) => (
          <button
            type="button"
            onClick={() => onToggleFilter(filter.id)}
            aria-pressed={activeFilters.includes(filter.id)}
            key={filter.id}
          >
            <Icon aria-hidden="true" /> {filter.label}
          </button>
        ))}
      </div>

      <section aria-labelledby="tbd-results-title">
        <div className="tbd-results-heading">
          <h2 id="tbd-results-title" aria-live="polite">
            {isLoading
              ? "Procurando…"
              : isError
                ? "Empresas"
                : formatBusinessResultCountLabel({
                    count: businesses.length,
                    hasNextPage,
                  })}
          </h2>
          {isNarrowed ? <button type="button" onClick={clearAll}>Limpar</button> : null}
          <Link to={mapHref}><Map aria-hidden="true" /> Ver no mapa</Link>
        </div>

        {isLoading ? <div className="tbd-state" role="status">Carregando empresas…</div> : null}

        {isError && !isLoading ? (
          <div className="tbd-state" role="alert">
            <strong>Não foi possível carregar as empresas agora.</strong>
            <span>Tente novamente em alguns instantes.</span>
          </div>
        ) : null}

        {!isLoading && !isError && businesses.length === 0 ? (
          <div className="tbd-state">
            <strong>Nenhuma empresa encontrada.</strong>
            <span>
              {isNarrowed
                ? "Tente outra categoria ou limpe a busca."
                : "A primeira pode ser a sua."}
            </span>
          </div>
        ) : null}

        {!isLoading && !isError && businesses.length > 0 ? (
          <ul className="tbd-list">
            {businesses.map((business) => (
              <BusinessDirectoryRow
                key={business.id}
                business={business}
                isSaved={savedStateFor(business.business_data_id)}
                onOpen={() => onOpenBusiness(business)}
                onToggleSave={onToggleSave}
              />
            ))}
          </ul>
        ) : null}

        {/* Com filtro da tela, a página seguinte pode ter o que a atual não tem. */}
        {!isLoading && !isError && hasNextPage ? (
          <button
            className="tbd-more"
            type="button"
            disabled={isLoadingMore}
            onClick={onLoadMore}
          >
            {isLoadingMore ? "Carregando…" : "Ver mais empresas"}
          </button>
        ) : null}
      </section>

      {!isLoading ? (
        <Link className="tbd-guide" to={guideHref}>
          <span>
            <strong>
              {searchQuery.trim()
                ? `Procurar "${searchQuery.trim()}" no guia do bairro`
                : "Tem mais comércio no guia do bairro"}
            </strong>
            <span>Telefone e endereço de quem ainda não tem página aqui.</span>
          </span>
          <ChevronRight aria-hidden="true" />
        </Link>
      ) : null}

      <section className="tbd-register">
        <div>
          <h2>Tem um negócio aqui?</h2>
          <p>Cadastre e seja encontrado por quem mora perto.</p>
        </div>
        <Link to={createHref}>Cadastrar meu negócio</Link>
      </section>
    </div>
  );
}

export default TerritoryBusinessDirectory;
