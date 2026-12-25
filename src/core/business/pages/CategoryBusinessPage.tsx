/**
 * CategoryBusinessPage: empresas de uma categoria no território, com os filtros
 * que fazem sentido para ela.
 */

import { useMemo, useState, useCallback } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  ChevronDown,
  MessageCircle,
  Navigation,
  Phone,
  Search,
  Star,
} from "lucide-react";
import { BusinessTile } from "@/core/business/components/BusinessTile";
import { NoticePage } from "@/shared/components/states/NoticePage";
import { getBusinessCategorySubject } from "@/shared/taxonomy/businessCategoryIdentity";
import { cn } from "@/shared/utils/cn";
import { extractErrorMessage } from "@/shared/utils/friendlyError";
import { buildTelUrl, buildWhatsAppUrl, openContactUrl } from "@/shared/utils/contactLinks";
import { useBusinessList } from "@/core/business/hooks/useBusinessList";
import { hasProvenVerifiedSeal } from "@/core/business/dataProvenance";
import { compareNearbyRating } from "@/core/nearby/utils/nearbyRating";
import {
  provenReviewCount,
  resolvePublicCardRating,
} from "@/core/business/utils/publicCardRating";
import { useBusinessUrls } from "@/core/business/hooks/useBusinessUrls";
import { useUserPosition } from "@/core/business/hooks/useUserPosition";
import { isProvenDistanceMeters, useBusinessDistance, useSortedByDistance } from "@/core/business/hooks/useBusinessDistance";
import { getCategoryConfig } from "@/core/business/config/categoryFilters";
import { isFacilitySelected } from "@/core/business/constants/facilities";
import { isServiceModeSelected } from "@/core/business/constants/serviceModes";
import { isOpen24Hours, resolveOpenNow } from "@/core/business/utils/openingHoursHelpers";
import { formatDistance } from "@/shared/utils/geolocation";
import { openSafeExternalUrl } from "@/shared/utils/safeRedirect";
import { useTerritoryLabels, getCategoryDescription } from "@/core/location/hooks/useTerritoryLabels";
import type { Business } from "@/core/business/types/Business";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { resolveCategoryResultsDisplay } from "./categoryResultsDisplay";

interface CategoryBusinessPageProps {
  resolved?: ResolvedTerritory;
  activeMemberIds?: string[];
}

// ── Category filter predicate (onda319a) ─────────────────────────────
// Todo filterKey de categoryFilters tem semantica aqui: antes is24h/kids/
// pets caiam no default (chip ativo, lista intacta = filtro falso) e
// wifi/accessibility/online so casavam o id exato, perdendo a empresa que
// gravou o rotulo do catalogo ("Wi-Fi Gratis", "Acessibilidade",
// "Atendimento Online"). Facilidade/modo passam pelo SSOT (id ou rotulo);
// 24h pelo helper de horario. Chave desconhecida e fail-closed (nada casa),
// nunca "mantem tudo". "nearby" e ordenacao por distancia (estado proprio
// da pagina), nao predicado por empresa.
export function matchesCategoryFilter(business: Business, filterKey: string): boolean {
  switch (filterKey) {
    case "openNow":
      return resolveOpenNow(business.horario_funcionamento) === true;
    case "verified":
      return hasProvenVerifiedSeal(business);
    case "premium":
      return Boolean(business.is_premium);
    case "delivery":
      return Boolean(business.tem_delivery);
    case "acceptsCard":
      return Boolean(business.aceita_cartao);
    case "acceptsPix":
      return Boolean(business.aceita_pix);
    case "wifi":
      return isFacilitySelected(business.facilidades ?? [], "wifi");
    case "accessibility":
      return isFacilitySelected(business.facilidades ?? [], "acessibilidade");
    case "kids":
      return isFacilitySelected(business.facilidades ?? [], "kids");
    case "pets":
      return isFacilitySelected(business.facilidades ?? [], "pet_friendly");
    case "online":
      return isServiceModeSelected(business.modos_atendimento ?? [], "online");
    case "is24h":
      return isOpen24Hours(business.horario_funcionamento);
    case "nearby":
      return true;
    default:
      return false;
  }
}

function CardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl bg-territory-surface border border-territory-border animate-pulse">
      <div className="h-36 bg-territory-raised/50" />
      <div className="p-4 space-y-3">
        <div className="flex gap-3">
          <div className="w-12 h-12 rounded-xl bg-territory-raised" />
          <div className="flex-1 space-y-2">
            <div className="h-4 bg-territory-raised rounded w-3/4" />
            <div className="h-3 bg-territory-raised rounded w-1/2" />
          </div>
        </div>
        <div className="h-3 bg-territory-raised rounded w-1/3" />
        <div className="flex gap-2">
          <div className="h-8 bg-territory-raised rounded flex-1" />
          <div className="h-8 bg-territory-raised rounded flex-1" />
        </div>
      </div>
    </div>
  );
}
const CHIP_CLASS =
  "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-territory-border bg-territory-surface px-4 text-[0.9375rem] font-medium text-territory-ink aria-pressed:border-transparent aria-pressed:bg-[hsl(var(--accent))] aria-pressed:text-territory-brand disabled:opacity-60";
const LIST_CLASS = "m-0 mt-1 list-none gap-x-8 p-0 md:grid md:grid-cols-2";
const CONTACT_CLASS =
  "h-11 w-11 shrink-0 rounded-full text-territory-muted-strong hover:bg-territory-raised";

// ── Main Page Component ──────────────────────────────────────────────
export default function CategoryBusinessPage({
  resolved,
  activeMemberIds,
}: CategoryBusinessPageProps) {
  const navigate = useNavigate();
  const params = useParams<{ state?: string; city?: string; district?: string; category: string }>();
  const categorySlug = params.category || "";
  
  // ✅ SSOT: URLs baseadas no território resolvido
  const businessUrls = useBusinessUrls(resolved);
  
  // ✅ Geolocalização do usuário
  const {
    position: userPosition,
    requestPosition,
    loading: positionLoading,
    error: positionError,
    isAvailable: gpsAvailable,
  } = useUserPosition();

  // Resolve niche config
  const config = getCategoryConfig(categorySlug);
  
  // ✅ SSOT: Labels contextuais por nível territorial
  const territoryLabels = useTerritoryLabels(resolved);
  // State
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilterKeys, setActiveFilterKeys] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState("rating");
  const [nearbyFilterActive, setNearbyFilterActive] = useState(false);

  // Fetch businesses for this category
  const {
    businesses,
    isLoading,
    isError,
    error,
    hasNextPage,
    isFetchingNextPage,
    loadMore,
    refetch,
  } = useBusinessList({
    category: config?.slug,
    searchQuery: searchQuery.trim() || undefined,
    enabled: true,
    routeResolved: resolved,
    activeMemberIds,
  });
  
  // ✅ Calcula distâncias
  const businessesWithDistance = useBusinessDistance(businesses, userPosition);
  
  // ✅ Ordena por distância se filtro ativo
  const sortedByDistance = useSortedByDistance(businessesWithDistance);

  // ── Client-side filtering (niche-specific) ─────────────────────────
  const filteredBusinesses = useMemo(() => {
    // Usa lista ordenada por distância se filtro ativo
    let result = nearbyFilterActive && userPosition ? [...sortedByDistance] : [...businessesWithDistance];

    // Apply active filters (predicado unico; chave sem semantica nao
    // mantem a lista intacta fingindo filtro aplicado)
    activeFilterKeys.forEach((key) => {
      result = result.filter((b) => matchesCategoryFilter(b, key));
    });

    // Sort (se não estiver usando ordenação por distância)
    if (!nearbyFilterActive) {
      switch (sortBy) {
        case "rating":
          result.sort((a, b) => compareNearbyRating(a.rating, b.rating));
          break;
        case "name_az":
          result.sort((a, b) => a.name.localeCompare(b.name));
          break;
        case "recent":
          result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
          break;
        case "reviews":
          // Contagem não provada (NaN/negativa/fracionária) vai para o fim,
          // nunca envenena o comparador nem ganha a ordenação.
          result.sort(
            (a, b) =>
              (provenReviewCount(b.total_reviews) ?? -1) -
              (provenReviewCount(a.total_reviews) ?? -1),
          );
          break;
        default:
          break;
      }
    }

    return result;
  }, [businessesWithDistance, sortedByDistance, activeFilterKeys, sortBy, nearbyFilterActive, userPosition]);

  // ── Handlers ───────────────────────────────────────────────────────
  const toggleFilter = useCallback((filterKey: string) => {
    setActiveFilterKeys((prev) => {
      const next = new Set(prev);
      if (next.has(filterKey)) {
        next.delete(filterKey);
      } else {
        next.add(filterKey);
      }
      return next;
    });
  }, []);

  const clearAllFilters = useCallback(() => {
    setActiveFilterKeys(new Set());
    setSearchQuery("");
  }, []);

  const handleBusinessClick = useCallback(
    (business: Business) => {
      if (!business.slug || !business.geographic_path) return;
      const url = businessUrls.canonical({
        id: business.id,
        slug: business.slug,
        is_premium: business.is_premium,
        geographic_path: business.geographic_path,
      });
      navigate(url);
    },
    [businessUrls, navigate],
  );

  // ── Fallback if unknown category ───────────────────────────────────
  if (!config) {
    return (
      <NoticePage
        title="Categoria não encontrada"
        primary={{ label: "Ver todas as empresas", to: businessUrls.list }}
      >
        Esse endereço não corresponde a nenhuma categoria.
      </NoticePage>
    );
  }

  const Icon = config.icon;
  const hasActiveFilters =
    activeFilterKeys.size > 0 || searchQuery.trim().length > 0;
  // Contagem, vazio e fim só afirmam total com a leitura completa.
  const resultsDisplay = resolveCategoryResultsDisplay({
    isLoading,
    isError,
    filteredCount: filteredBusinesses.length,
    hasNextPage,
    hasActiveFilters,
  });
  const isPending = isLoading || resultsDisplay.isUnknown;
  const showDistance = nearbyFilterActive && Boolean(userPosition);

  return (
    <main className="mx-auto w-[min(100%_-_2rem,60rem)] bg-territory-canvas pb-10 pt-2 text-territory-ink">
      <Link
        to={businessUrls.list}
        className="inline-flex min-h-11 items-center gap-2 text-territory-muted-strong"
      >
        <ArrowLeft className="h-5 w-5" aria-hidden="true" /> Empresas
      </Link>

      <header
        className="community-type mt-1 flex items-start gap-4"
        data-subject={getBusinessCategorySubject(config.slug)}
      >
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[hsl(var(--type-soft))] text-[hsl(var(--type))]">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h1 className="mb-0 mt-0 text-territory-ink text-[1.75rem] font-semibold leading-tight tracking-[-0.02em]">
            {config.labelPlural}
          </h1>
          <p className="mb-0 mt-1 text-territory-muted-strong">
            {getCategoryDescription(config.description, resolved)}
          </p>
        </div>
      </header>

      <label className="relative mt-5 block">
        <span className="sr-only">Buscar em {config.labelPlural}</span>
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-territory-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder={`Buscar em ${config.labelPlural.toLowerCase()}`}
          className="h-12 w-full rounded-full bg-territory-raised pl-12 pr-4 placeholder:text-territory-muted focus:ring-2 focus:ring-territory-focus"
        />
      </label>

      <div
        className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-hide"
        role="group"
        aria-label="Ordem e filtros"
      >
        <label className="relative mb-0 shrink-0">
          <span className="sr-only">Ordenar</span>
          <select
            value={sortBy}
            disabled={showDistance}
            onChange={(event) => setSortBy(event.target.value)}
            className={cn(CHIP_CLASS, "appearance-none pr-10")}
          >
            {config.sortOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
            aria-hidden="true"
          />
        </label>
        {gpsAvailable ? (
          <button
            type="button"
            aria-pressed={showDistance}
            disabled={positionLoading}
            onClick={() => {
              if (!userPosition && !positionLoading) requestPosition();
              setNearbyFilterActive(!nearbyFilterActive);
            }}
            className={CHIP_CLASS}
          >
            <Navigation className="h-4 w-4" aria-hidden="true" />
            {positionLoading ? "Localizando…" : "Perto de mim"}
          </button>
        ) : null}
        {config.filters.filter((filter) => filter.filterKey !== "nearby").map((filter) => {
          const FilterIcon = filter.icon;
          return (
            <button
              key={filter.id}
              type="button"
              aria-pressed={activeFilterKeys.has(filter.filterKey)}
              onClick={() => toggleFilter(filter.filterKey)}
              className={CHIP_CLASS}
            >
              <FilterIcon className="h-4 w-4" aria-hidden="true" />
              {filter.label}
            </button>
          );
        })}
      </div>

      {positionError && nearbyFilterActive ? (
        <p className="mb-0 mt-3 text-territory-error" role="alert">
          {positionError}{" "}
          <button
            type="button"
            onClick={requestPosition}
            className="font-semibold underline underline-offset-4"
          >
            Tentar novamente
          </button>
        </p>
      ) : null}

      <div className="mt-5 flex items-center justify-between gap-3">
        <h2 className="mb-0 mt-0 text-lg font-semibold" aria-live="polite">
          {isPending
            ? "Procurando…"
            : isError
              ? "Empresas"
              : `${filteredBusinesses.length}${hasNextPage ? "+" : ""} ${
                  filteredBusinesses.length === 1 && !hasNextPage ? "empresa" : "empresas"
                }`}
        </h2>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={clearAllFilters}
            className="font-semibold text-territory-brand"
          >
            Limpar
          </button>
        ) : null}
      </div>

      {isPending ? (
        <ul className={LIST_CLASS} aria-hidden="true">
          {[0, 1, 2, 3].map((row) => (
            <li key={row} className="flex min-h-[5.5rem] items-center gap-3.5">
              <span className="h-16 w-16 animate-pulse rounded-2xl bg-territory-raised motion-reduce:animate-none" />
              <span className="h-10 flex-1 animate-pulse rounded-xl bg-territory-raised motion-reduce:animate-none" />
            </li>
          ))}
        </ul>
      ) : isError ? (
        <div className="py-12 text-center" role="alert">
          <p className="mb-0 font-semibold">Não foi possível carregar as empresas</p>
          <p className="mb-0 mt-1 text-territory-muted-strong">
            {extractErrorMessage(error, "Tente de novo em instantes.")}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 rounded-full bg-territory-brand px-6 font-semibold text-territory-on-brand"
          >
            Tentar novamente
          </button>
        </div>
      ) : filteredBusinesses.length === 0 ? (
        <div className="py-12 text-center">
          <p className="mb-0 font-semibold">
            {resultsDisplay.emptyKind === "partial" ? "Nada nas primeiras empresas" : "Nada por aqui ainda"}
          </p>
          <p className="mb-0 mt-1 text-territory-muted-strong">
            {resultsDisplay.emptyKind === "partial"
              ? "Toque em Ver mais para continuar procurando."
              : hasActiveFilters
              ? "Tente tirar um filtro ou mudar a busca."
              : `Ainda não há ${config.labelPlural.toLowerCase()} ${territoryLabels.emptyContext}.`}
          </p>
        </div>
      ) : (
        <ul className={LIST_CLASS}>
          {filteredBusinesses.map((business) => {
            const openStatus = config.showOpenStatus
              ? resolveOpenNow(business.horario_funcionamento)
              : null;
            const rating = resolvePublicCardRating(business.rating, business.total_reviews);
            const phoneUrl = buildTelUrl(business.phone);
            const whatsAppUrl = buildWhatsAppUrl(business.whatsapp);
            return (
              <li key={business.id} className="flex min-w-0 items-center">
                <button
                  type="button"
                  onClick={() => handleBusinessClick(business)}
                  className="min-h-[5.5rem] min-w-0 flex-1 !justify-start gap-3.5 text-left"
                >
                  <BusinessTile
                    category={business.category}
                    logoUrl={business.logo_url}
                    className="h-16 w-16 shrink-0 rounded-[1.125rem]"
                  />
                  <span className="min-w-0 text-[0.9375rem] leading-snug text-territory-muted">
                    <span className="block text-base font-medium text-territory-ink">
                      {business.name}
                      {hasProvenVerifiedSeal(business) ? (
                        <BadgeCheck
                          className="ml-1 inline h-4 w-4 align-[-0.125rem] text-territory-brand"
                          role="img"
                          aria-label="Empresa verificada"
                        />
                      ) : null}
                    </span>
                    {business.subcategoria ? (
                      <span className="block truncate">{business.subcategoria}</span>
                    ) : null}
                    <span className="flex flex-wrap gap-x-3">
                      {openStatus === null ? null : (
                        <span className={openStatus ? "font-medium text-territory-success" : undefined}>
                          {openStatus ? "Aberto agora" : "Fechado agora"}
                        </span>
                      )}
                      {rating.kind === "rated" ? (
                        <span className="inline-flex items-center gap-1 font-medium text-territory-ink">
                          <Star className="h-4 w-4 fill-territory-star text-territory-star" aria-hidden="true" />
                          {business.rating.toFixed(1).replace(".", ",")}
                          <span className="font-normal text-territory-muted">
                            ({business.total_reviews})
                          </span>
                        </span>
                      ) : null}
                      {showDistance && isProvenDistanceMeters(business.distance) ? (
                        <span>{formatDistance(business.distance)}</span>
                      ) : null}
                      {config.showDeliveryBadge && business.tem_delivery ? (
                        <span>Entrega</span>
                      ) : null}
                    </span>
                  </span>
                </button>
                {whatsAppUrl ? (
                  <button
                    type="button"
                    className={CONTACT_CLASS}
                    aria-label={`Chamar ${business.name} no WhatsApp`}
                    onClick={() =>
                      openSafeExternalUrl(whatsAppUrl, {
                        context: "category-business-whatsapp",
                      })
                    }
                  >
                    <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  </button>
                ) : phoneUrl ? (
                  <button
                    type="button"
                    className={CONTACT_CLASS}
                    aria-label={`Ligar para ${business.name}`}
                    onClick={() => openContactUrl(phoneUrl)}
                  >
                    <Phone className="h-5 w-5" aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {hasNextPage ? (
        <button
          type="button"
          onClick={() => loadMore()}
          disabled={isFetchingNextPage}
          className="mt-4 min-h-12 w-full rounded-full border border-territory-border bg-territory-surface font-semibold sm:w-auto sm:px-8"
        >
          {isFetchingNextPage ? "Carregando…" : "Ver mais"}
        </button>
      ) : null}
    </main>
  );
}
