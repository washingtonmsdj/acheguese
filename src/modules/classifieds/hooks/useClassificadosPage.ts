import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  useClassificados,
  type ClassificadoWithVendedor,
} from "@/core/classifieds/hooks/useClassificados";
import { useVendedores } from "./useVendedores";
import { useClassifiedUrls } from "./useClassifiedUrls";
import { classifiedUrlService } from "@/core/classifieds/services";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import { matchesClassifiedCondition } from "@/core/classifieds/services/classifieds.filters";

export type ViewMode = "anuncios" | "vendedores";

export interface ClassificadosFilters {
  category: string;
  search: string;
  sortBy: string;
  sort: string;
  priceMin: string;
  priceMax: string;
  condition: string;      // novo | usado | seminovo | todos
  delivery: string;       // entrega | retirada | todos
  hasPhoto: boolean;
  onlyDonations: boolean;
  sellerType: string;     // profissional | particular | todos
  stateSlug: string;
  citySlug: string;
  locationSlug: string;
}

interface UseClassificadosPageOptions {
  routeResolved?: ResolvedTerritory;
  activeMemberIds?: string[];
}

const DEFAULT_FILTERS: ClassificadosFilters = {
  category: "todos",
  search: "",
  sortBy: "recente",
  sort: "recente",
  priceMin: "",
  priceMax: "",
  condition: "todos",
  delivery: "todos",
  hasPhoto: false,
  onlyDonations: false,
  sellerType: "todos",
  stateSlug: "",
  citySlug: "",
  locationSlug: "",
};

export function useClassificadosPage(options: UseClassificadosPageOptions = {}) {
  const { routeResolved, activeMemberIds } = options;
  const navigate = useNavigate();
  const classifiedUrls = useClassifiedUrls();
  const [viewMode, setViewMode] = useState<ViewMode>("anuncios");
  const [filters, setFilters] = useState<ClassificadosFilters>(DEFAULT_FILTERS);

  const {
    classificados,
    isLoading,
    error: anunciosError,
    refetch: refetchAnuncios,
  } = useClassificados({
    filters: {
      category: filters.category !== "todos" ? filters.category : undefined,
      search: filters.search || undefined,
      sortBy: filters.sortBy,
      priceMin: filters.priceMin ? parseFloat(filters.priceMin) : undefined,
      priceMax: filters.priceMax ? parseFloat(filters.priceMax) : undefined,
      onlyDonations: filters.onlyDonations || undefined,
    },
    routeResolved,
    activeMemberIds,
    uiTerritoryFilter:
      filters.stateSlug && filters.citySlug
        ? {
            stateSlug: filters.stateSlug,
            citySlug: filters.citySlug,
            locationSlug: filters.locationSlug || undefined,
          }
        : undefined,
  });

  const {
    vendedores,
    isLoading: isLoadingVendedores,
    error: vendedoresError,
    refetch: refetchVendedores,
  } = useVendedores({
    routeResolved,
    activeMemberIds,
    search: filters.search || undefined,
  });

  // Filtros locais adicionais (condição, foto, tipo vendedor)
  const filteredClassificados = classificados.filter((c) => {
    if (filters.hasPhoto && (!c.fotos || c.fotos.length === 0)) return false;
    if (!matchesClassifiedCondition(c.condition, filters.condition)) return false;
    return true;
  });

  const activeCount = filteredClassificados.filter((c) => c.status === "active").length;

  const handleCategoryChange = useCallback(
    (cat: string) => setFilters((f) => ({ ...f, category: cat })),
    [],
  );
  const handleSearchChange = useCallback(
    (s: string) => setFilters((f) => ({ ...f, search: s })),
    [],
  );
  const handleSortChange = useCallback(
    (s: string) => setFilters((f) => ({ ...f, sortBy: s, sort: s })),
    [],
  );
  const handlePriceMinChange = useCallback(
    (v: string) =>
      setFilters((f) => ({
        ...f,
        priceMin: v,
        onlyDonations: v ? false : f.onlyDonations,
      })),
    [],
  );
  const handlePriceMaxChange = useCallback(
    (v: string) =>
      setFilters((f) => ({
        ...f,
        priceMax: v,
        onlyDonations: v ? false : f.onlyDonations,
      })),
    [],
  );
  const handleOnlyDonationsChange = useCallback(
    (v: boolean) =>
      setFilters((f) => ({
        ...f,
        onlyDonations: v,
        // Doação é grátis: faixa de preço junto só geraria lista vazia.
        priceMin: v ? "" : f.priceMin,
        priceMax: v ? "" : f.priceMax,
      })),
    [],
  );
  const handleConditionChange = useCallback(
    (v: string) => setFilters((f) => ({ ...f, condition: v })),
    [],
  );
  const handleDeliveryChange = useCallback(
    (v: string) => setFilters((f) => ({ ...f, delivery: v })),
    [],
  );
  const handleHasPhotoChange = useCallback(
    (v: boolean) => setFilters((f) => ({ ...f, hasPhoto: v })),
    [],
  );
  const handleSellerTypeChange = useCallback(
    (v: string) => setFilters((f) => ({ ...f, sellerType: v })),
    [],
  );
  const handleClearFilters = useCallback(
    () => setFilters(DEFAULT_FILTERS),
    [],
  );
  const handleStateSlugChange = useCallback(
    (value: string) =>
      setFilters((f) => ({
        ...f,
        stateSlug: value,
        citySlug: value === f.stateSlug ? f.citySlug : "",
        locationSlug: "",
      })),
    [],
  );
  const handleCitySlugChange = useCallback(
    (value: string) =>
      setFilters((f) => ({
        ...f,
        citySlug: value,
        locationSlug: "",
      })),
    [],
  );
  const handleLocationSlugChange = useCallback(
    (value: string) => setFilters((f) => ({ ...f, locationSlug: value })),
    [],
  );
  const handleClassificadoClick = useCallback(
    (c: ClassificadoWithVendedor) => {
      const publicUrl = classifiedUrlService.buildPublicUrl(c);
      if (publicUrl) {
        navigate(publicUrl);
      }
    },
    [navigate],
  );
  const handleNewClassificado = useCallback(
    () => navigate(classifiedUrls.new),
    [navigate, classifiedUrls],
  );
  const handleLoadMore = useCallback(() => {}, []);

  return {
    // View mode
    viewMode,
    setViewMode,

    // Data
    classificados: filteredClassificados,
    // Onda 285B: sem isto o erro da listagem principal era descartado
    // e virava "Nenhum anúncio encontrado" (vazio falso).
    anunciosError,
    refetchAnuncios,
    vendedores,
    vendedoresError,
    refetchVendedores,
    activeCount,
    filters,
    
    // Loading / erro honesto (erro != vazio): página mostra alerta+retry
    isLoading: viewMode === "anuncios" ? isLoading : isLoadingVendedores,
    classificadosError: viewMode === "anuncios" ? anunciosError : null,
    refetchClassificados: refetchAnuncios,
    isFetchingNextPage: false,
    hasNextPage: false,

    // Filter handlers
    handleCategoryChange,
    handleSearchChange,
    handleSortChange,
    handlePriceMinChange,
    handlePriceMaxChange,
    handleConditionChange,
    handleDeliveryChange,
    handleHasPhotoChange,
    handleOnlyDonationsChange,
    handleSellerTypeChange,
    handleStateSlugChange,
    handleCitySlugChange,
    handleLocationSlugChange,
    handleClearFilters,

    // Actions
    handleClassificadoClick,
    handleNewClassificado,
    handleLoadMore,
  };
}

