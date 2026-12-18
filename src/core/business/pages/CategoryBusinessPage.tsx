/**
 * CategoryBusinessPage — Listagem de empresas por categoria (niche-aware)
 *
 * ✅ Filtros específicos por nicho (restaurante ≠ saúde ≠ educação)
 * ✅ Status aberto/fechado em tempo real
 * ✅ Usa BusinessService (SSOT) via useBusinessList
 * ✅ Integração territorial
 * ✅ Infinite scroll
 * ✅ Responsivo + dark theme
 */

import { useMemo, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, Search, X, SlidersHorizontal, ChevronDown,
  Star, MapPin, Clock, Navigation, BadgeCheck, Heart, MessageCircle,
  Truck, Phone, Store, Loader2, AlertCircle, Locate,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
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
import type { CategoryConfig, FilterOption } from "@/core/business/config/categoryFilters";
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

// ── Skeleton ─────────────────────────────────────────────────────────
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
    hasPermission: gpsPermission,
  } = useUserPosition();

  // Resolve niche config
  const config = getCategoryConfig(categorySlug);
  
  // ✅ SSOT: Labels contextuais por nível territorial
  const territoryLabels = useTerritoryLabels(resolved);
  // State
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilterKeys, setActiveFilterKeys] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState("rating");
  const [showFilters, setShowFilters] = useState(false);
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
      <div className="min-h-screen bg-territory-canvas flex items-center justify-center p-4">
        <div className="text-center">
          <Store className="h-16 w-16 text-territory-muted mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-territory-ink mb-2">Categoria não encontrada</h1>
          <p className="text-territory-muted mb-4">A categoria "{categorySlug}" não existe.</p>
          <Button onClick={() => navigate(businessUrls.list)} variant="outline" className="border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised">Voltar</Button>
        </div>
      </div>
    );
  }

  const Icon = config.icon;
  const hasActiveFilters = activeFilterKeys.size > 0 || searchQuery.trim().length > 0;
  // Contagem/vazio/fim só afirmam total com a leitura completa:
  // página parcial é "N+ até aqui", erro/desconhecido nunca é zero.
  const resultsDisplay = resolveCategoryResultsDisplay({
    isLoading,
    isError,
    filteredCount: filteredBusinesses.length,
    hasNextPage,
    hasActiveFilters,
  });

  return (
    <div className="min-h-screen bg-territory-canvas text-territory-ink flex flex-col">
      {/* ── HERO HEADER ──────────────────────────────────────────── */}
      <section className="relative border-b border-territory-border bg-gradient-to-br from-territory-brand/10 via-territory-surface to-territory-sun/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 md:py-10">
          {/* Back button */}
          <button
            onClick={() => navigate(businessUrls.list)}
            className="flex items-center gap-1.5 text-territory-muted hover:text-territory-ink transition-colors mb-4 text-sm"
          >
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>

          <div className="flex items-center gap-4">
            <div className="rounded-2xl border border-territory-border bg-territory-brand/10 p-3 md:p-4">
              <Icon className="h-7 w-7 text-territory-brand md:h-9 md:w-9" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-territory-ink font-heading">
                {config.labelPlural}
              </h1>
              <p className="text-sm text-territory-muted mt-1 max-w-lg">
                {getCategoryDescription(config.description, resolved)}
              </p>
            </div>
          </div>

          {/* Search */}
          <div className="mt-5 max-w-xl relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-territory-muted pointer-events-none" />
            <Input
              type="search"
              placeholder={`Buscar em ${config.labelPlural.toLowerCase()}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 pr-10 h-11 bg-territory-surface border-territory-border text-territory-ink placeholder:text-territory-muted rounded-lg"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-territory-raised flex items-center justify-center hover:bg-territory-raised/80 transition-colors"
              >
                <X className="w-3.5 h-3.5 text-territory-muted" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ── FILTERS BAR ──────────────────────────────────────────── */}
      <div className="sticky top-0 z-40 bg-territory-surface/95 backdrop-blur-lg border-b border-territory-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3">
          {/* Filter chips (scrollable) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
            {/* Perto de mim button */}
            {gpsAvailable && (
              <button
                onClick={() => {
                  if (!userPosition && !positionLoading) {
                    requestPosition();
                  }
                  setNearbyFilterActive(!nearbyFilterActive);
                }}
                disabled={positionLoading}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all shrink-0 border",
                  nearbyFilterActive && userPosition
                    ? "bg-territory-brand text-territory-on-image border-territory-brand shadow-md"
                    : "bg-territory-surface border-territory-border text-territory-muted hover:border-territory-brand/40 hover:text-territory-brand",
                  positionLoading && "opacity-50 cursor-wait"
                )}
              >
                {positionLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Locate className="h-3.5 w-3.5" />
                )}
                Perto de mim
                {nearbyFilterActive && userPosition && <X className="h-3 w-3 ml-0.5" />}
              </button>
            )}
            
            {/* Toggle filters panel */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium border transition-all shrink-0",
                showFilters
                  ? "bg-territory-brand/10 border-territory-brand/30 text-territory-brand"
                  : "bg-territory-raised border-territory-border text-territory-muted hover:border-territory-brand/30"
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filtros
              {activeFilterKeys.size > 0 && (
                <span className="bg-territory-brand text-territory-on-image text-[10px] font-bold rounded-full h-4 w-4 flex items-center justify-center">
                  {activeFilterKeys.size}
                </span>
              )}
            </button>

            {/* Quick filter chips */}
            {config.filters.filter((filter) => filter.filterKey !== "nearby").map((filter) => {
              const FilterIcon = filter.icon;
              const isActive = activeFilterKeys.has(filter.filterKey);
              return (
                <button
                  key={filter.id}
                  onClick={() => toggleFilter(filter.filterKey)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-all shrink-0 border",
                    isActive
                      ? "bg-territory-brand text-territory-on-image border-territory-brand shadow-md"
                      : "bg-territory-surface border-territory-border text-territory-muted hover:border-territory-brand/40 hover:text-territory-brand"
                  )}
                >
                  <FilterIcon className="h-3.5 w-3.5" />
                  {filter.label}
                  {isActive && <X className="h-3 w-3 ml-0.5" />}
                </button>
              );
            })}
          </div>
          
          {/* GPS Error Message */}
          {positionError && nearbyFilterActive && (
            <div className="mt-2 px-3 py-2 bg-destructive/10 border border-destructive/20 rounded-lg flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-destructive flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="text-xs text-destructive font-medium">{positionError}</p>
                <button
                  onClick={requestPosition}
                  className="text-xs text-destructive underline hover:no-underline mt-1"
                >
                  Tentar novamente
                </button>
              </div>
            </div>
          )}

          {/* Expanded filter panel */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="pt-3 pb-1 flex items-center justify-between">
                  {/* Sort */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-territory-muted">Ordenar:</span>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className="bg-territory-raised border border-territory-border rounded-lg px-2.5 py-1.5 text-xs text-territory-ink focus:outline-none focus:ring-1 focus:ring-territory-focus"
                    >
                      {config.sortOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.label}</option>
                      ))}
                    </select>
                  </div>

                  {hasActiveFilters && (
                    <Button size="sm" variant="ghost" onClick={clearAllFilters}
                      className="text-xs text-territory-muted hover:text-territory-ink">
                      Limpar filtros
                    </Button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* ── RESULTS COUNT ────────────────────────────────────────── */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 pb-2">
        <p className="text-sm text-territory-muted">{resultsDisplay.countLabel}</p>
      </div>

      {/* ── GRID ─────────────────────────────────────────────────── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex-1 w-full">
        {/* Loading (inclui leitura ainda sem dado: desconhecido ≠ vazio) */}
        {(isLoading || resultsDisplay.isUnknown) && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        )}

        {/* Error */}
        {isError && (
          <div className="text-center py-16">
            <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h3 className="text-lg font-bold text-territory-ink mb-2">Erro ao carregar</h3>
            <p className="text-sm text-territory-muted mb-4">{extractErrorMessage(error, "Tente novamente.")}</p>
            <Button onClick={() => refetch()} variant="outline" className="border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised">Tentar novamente</Button>
          </div>
        )}

        {/* Empty: parcial não afirma ausência (há próxima página) */}
        {resultsDisplay.emptyKind !== "none" && (
          <div className="text-center py-16">
            <Icon className="mx-auto mb-4 h-12 w-12 text-territory-brand" />
            <h3 className="text-lg font-bold text-territory-ink mb-2">
              {resultsDisplay.emptyKind === "partial" ? "Nenhum resultado até aqui" : "Nenhum resultado"}
            </h3>
            <p className="text-sm text-territory-muted mb-4">
              {resultsDisplay.emptyKind === "partial"
                ? "Nenhuma empresa carregada corresponde à busca. Carregue mais para continuar procurando."
                : hasActiveFilters
                  ? "Nenhuma empresa corresponde aos filtros. Tente ajustar."
                  : `Ainda não há ${config.labelPlural.toLowerCase()} cadastrados ${territoryLabels.emptyContext}.`}
            </p>
            {hasActiveFilters && (
              <Button onClick={clearAllFilters} variant="outline" size="sm" className="border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised">Limpar filtros</Button>
            )}
          </div>
        )}

        {/* Business Cards */}
        {!isLoading && !isError && filteredBusinesses.length > 0 && (
          <motion.div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
            initial="hidden"
            animate="visible"
            variants={{
              hidden: { opacity: 0 },
              visible: { opacity: 1, transition: { staggerChildren: 0.04 } },
            }}
          >
            {filteredBusinesses.map((business) => {
              const openStatus = config.showOpenStatus
                ? resolveOpenNow(business.horario_funcionamento)
                : null;
              const ratingDisplay = resolvePublicCardRating(
                business.rating,
                business.total_reviews,
              );

              return (
                <motion.article
                  key={business.id}
                  variants={{ hidden: { opacity: 0, y: 16 }, visible: { opacity: 1, y: 0 } }}
                  whileHover={{ scale: 1.01 }}
                  onClick={() => handleBusinessClick(business)}
                  className="group relative overflow-hidden rounded-xl bg-territory-surface border border-territory-border hover:border-territory-brand/40 hover:shadow-lg transition-all cursor-pointer"
                  role="article"
                  aria-label={`${business.name} - ${config.label}`}
                >
                  {/* Cover */}
                  <div className="relative h-36 bg-territory-raised/30 overflow-hidden">
                    {business.banner_url ? (
                      <img
                        src={business.banner_url}
                        alt={`Capa de ${business.name}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-territory-brand/10">
                          <Icon className="h-7 w-7 text-territory-brand" />
                        </div>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-territory-image-overlay/50 via-transparent to-transparent" />

                    {/* Badges */}
                    <div className="absolute top-3 left-3 flex items-center gap-1.5">
                      {business.is_premium && (
                        <Badge className="bg-warning text-warning-foreground border-0 text-[10px] font-bold shadow-md">
                          ⭐ Premium
                        </Badge>
                      )}
                    </div>

                    {/* Open/Closed status */}
                    {openStatus !== null && (
                      <div className="absolute bottom-3 left-3">
                        <Badge className={cn(
                          "border-0 shadow-md text-[10px] font-semibold",
                          openStatus
                            ? "bg-success/90 text-success-foreground"
                            : "bg-destructive/90 text-destructive-foreground"
                        )}>
                          <Clock className="w-3 h-3 mr-1" />
                          {openStatus ? "Aberto agora" : "Fechado"}
                        </Badge>
                      </div>
                    )}

                    {/* Delivery badge */}
                    {config.showDeliveryBadge && business.tem_delivery && (
                      <div className="absolute bottom-3 right-3">
                        <Badge className="bg-territory-sun/90 text-territory-ink border-0 text-[10px] shadow-md">
                          <Truck className="w-3 h-3 mr-1" /> Delivery
                        </Badge>
                      </div>
                    )}
                  </div>

                  {/* Content */}
                  <div className="p-4 space-y-2.5">
                    {/* Name + verified */}
                    <div className="flex items-start gap-2.5">
                      {business.logo_url && (
                        <img
                          src={business.logo_url}
                          alt={`Logo ${business.name}`}
                          className="w-11 h-11 rounded-xl object-cover border border-territory-border shrink-0"
                          loading="lazy"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-bold text-territory-ink truncate group-hover:text-territory-brand transition-colors text-sm">
                            {business.name}
                          </h3>
                          {hasProvenVerifiedSeal(business) && (
                            <BadgeCheck className="w-4 h-4 text-territory-brand shrink-0" />
                          )}
                        </div>
                        {business.subcategoria && (
                          <p className="text-xs text-territory-muted truncate">{business.subcategoria}</p>
                        )}
                      </div>
                    </div>

                    {/* Rating */}
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-0.5">
                        {[...Array(5)].map((_, i) => (
                          <Star
                            key={i}
                            className={cn(
                              "w-3.5 h-3.5",
                              i < ratingDisplay.filledStars ? "fill-warning text-warning" : "text-territory-border"
                            )}
                          />
                        ))}
                      </div>
                      <span className="text-xs font-semibold text-territory-ink">{ratingDisplay.label}</span>
                      {/* Distance badge */}
                      {isProvenDistanceMeters(business.distance) && nearbyFilterActive && (
                        <Badge variant="secondary" className="border-territory-border bg-territory-raised px-1.5 py-0 ml-auto text-[10px] text-territory-ink">
                          <Navigation className="w-3 h-3 mr-0.5" />
                          {formatDistance(business.distance)}
                        </Badge>
                      )}
                    </div>

                    {/* Specialties chips */}
                    {business.especialidades && business.especialidades.length > 0 && (
                      <div className="flex gap-1.5 overflow-hidden">
                        {business.especialidades.slice(0, 3).map((spec) => (
                          <span
                            key={spec}
                            className="text-[10px] bg-territory-raised text-territory-muted-strong px-2 py-0.5 rounded-full border border-territory-border truncate"
                          >
                            {spec}
                          </span>
                        ))}
                        {business.especialidades.length > 3 && (
                          <span className="text-[10px] text-territory-muted">+{business.especialidades.length - 3}</span>
                        )}
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex gap-2 pt-1">
                      {business.whatsapp && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 h-8 text-xs bg-success/10 border-success/30 hover:bg-success/20 text-success"
                          onClick={(e) => {
                            e.stopPropagation();
                            const url = buildWhatsAppUrl(business.whatsapp);
                            if (url) {
                              openSafeExternalUrl(url, {
                                context: "category-business-whatsapp",
                              });
                            }
                          }}
                        >
                          <MessageCircle className="w-3.5 h-3.5 mr-1" /> WhatsApp
                        </Button>
                      )}
                      {business.phone && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 h-8 border-territory-border bg-territory-surface text-xs text-territory-muted hover:border-territory-brand/30 hover:bg-territory-raised hover:text-territory-brand"
                          onClick={(e) => {
                            e.stopPropagation();
                            const url = buildTelUrl(business.phone);
                            openContactUrl(url);
                          }}
                        >
                          <Phone className="w-3.5 h-3.5 mr-1" /> Ligar
                        </Button>
                      )}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </motion.div>
        )}

        {/* Infinite scroll trigger */}
        {hasNextPage && (
          <div className="py-8 flex justify-center">
            {isFetchingNextPage ? (
              <div className="flex items-center gap-2 text-territory-brand">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm">Carregando mais...</span>
              </div>
            ) : (
              <Button onClick={() => loadMore()} variant="outline" size="sm" className="border-territory-border bg-territory-surface text-territory-ink hover:bg-territory-raised">
                Carregar mais
              </Button>
            )}
          </div>
        )}

        {/* End message: com busca/filtro, o fim é dos filtrados */}
        {resultsDisplay.endLabelKind !== "none" && (
          <p className="text-center py-8 text-territory-muted text-sm">
            {resultsDisplay.endLabelKind === "filtered"
              ? "Você viu todos os resultados com os filtros aplicados"
              : territoryLabels.allResultsLabel}
          </p>
        )}
      </main>
    </div>
  );
}
