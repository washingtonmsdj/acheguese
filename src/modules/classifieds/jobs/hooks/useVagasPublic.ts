/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * USE VAGAS PUBLIC — Hook para listagem pública de vagas
 * ═══════════════════════════════════════════════════════════════════════════════
 * 
 * Responsabilidade:
 * - Listagem territorial com filtros e ordenação
 * - Paginação/infinite scroll
 * - Cache via React Query
 * - SSOT: usa VagasService (nunca acessa Supabase diretamente)
 * 
 * Página: /vagas/:uf/:cidade
 * 
 * @version 3.0.0 - Hook Completo AAA
 */

import { useState, useCallback, useMemo } from 'react';
import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { VagasService } from '../services/VagasService';
import type {
  Vaga,
  VagaFilters,
  VagaSortOption,
  VagasPaginatedResult,
} from '../types/vagas.types';
import { deriveVagasPagination } from './vagasPublicPagination';

// ═══════════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════════

interface UseVagasPublicParams {
  locationId: string;
  locationIds?: string[];
  initialFilters?: VagaFilters;
  initialSort?: VagaSortOption;
  pageSize?: number;
}

interface UseVagasPublicReturn {
  // Dados
  vagas: Vaga[];
  total: number;
  hasMore: boolean;
  page: number;
  /** Lista parcial (carregado < total): a UI sinaliza, nunca finge inteira. */
  isTruncated: boolean;
  
  // Estados
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  isFetchingNextPage: boolean;
  /** Falha ao buscar a página seguinte: lista carregada fica, retry é dela. */
  isFetchNextPageError: boolean;
  
  // Filtros
  filters: VagaFilters;
  setFilters: (filters: VagaFilters) => void;
  updateFilter: <K extends keyof VagaFilters>(key: K, value: VagaFilters[K]) => void;
  clearFilters: () => void;
  hasActiveFilters: boolean;
  
  // Ordenação
  sort: VagaSortOption;
  setSort: (sort: VagaSortOption) => void;
  
  // Ações
  fetchNextPage: () => void;
  refetch: () => void;
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════════════════════

const DEFAULT_PAGE_SIZE = 20;
const STALE_TIME = 5 * 60 * 1000; // 5 minutos

// ═══════════════════════════════════════════════════════════════════════════════
// HOOK
// ═══════════════════════════════════════════════════════════════════════════════

export function useVagasPublic(params: UseVagasPublicParams): UseVagasPublicReturn {
  const {
    locationId,
    locationIds,
    initialFilters = {},
    initialSort = 'newest',
    pageSize = DEFAULT_PAGE_SIZE,
  } = params;

  // Estados locais
  const [filters, setFiltersState] = useState<VagaFilters>(initialFilters);
  const [sort, setSort] = useState<VagaSortOption>(initialSort);

  // Query key baseada em todos os parâmetros
  const queryKey = useMemo(() => 
    ['vagas', locationId, locationIds, filters, sort],
    [locationId, locationIds, filters, sort]
  );

  // Infinite query para paginação
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    isLoading,
    isError,
    error,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam = 0 }) => {
      const result = await VagasService.getVagas({
        locationId,
        locationIds,
        filters,
        sort,
        limit: pageSize,
        offset: pageParam,
      });
      return result;
    },
    getNextPageParam: (lastPage: VagasPaginatedResult) => {
      if (!lastPage.hasMore) return undefined;
      return lastPage.page * pageSize;
    },
    initialPageParam: 0,
    staleTime: STALE_TIME,
    enabled: !!locationId,
  });

  // Flatten pages
  const vagas = useMemo(() => {
    return data?.pages.flatMap(page => page.vagas) ?? [];
  }, [data]);

  // Paginação da ÚLTIMA página carregada (onda 285B): derivar da
  // primeira mantinha hasMore true para sempre após carregar tudo
  // (botão "Ver mais" eterno, clique morto) e congelava o total.
  const { total, page, hasMore, isTruncated } = useMemo(
    () => deriveVagasPagination(data?.pages),
    [data],
  );

  // Handlers de filtros
  const setFilters = useCallback((newFilters: VagaFilters) => {
    setFiltersState(newFilters);
  }, []);

  const updateFilter = useCallback(<K extends keyof VagaFilters>(key: K, value: VagaFilters[K]) => {
    setFiltersState(prev => ({ ...prev, [key]: value }));
  }, []);

  const clearFilters = useCallback(() => {
    setFiltersState({});
  }, []);

  // Verificar se há filtros ativos
  const hasActiveFilters = useMemo(() => {
    return Object.values(filters).some(v => 
      v !== undefined && v !== null && 
      !(Array.isArray(v) && v.length === 0)
    );
  }, [filters]);

  return {
    // Dados
    vagas,
    total,
    hasMore,
    page,
    isTruncated,

    // Estados
    isLoading,
    // Erro cheio só sem nenhum dado (onda 285B): falha de página
    // seguinte/refetch com lista na tela não apaga o que carregou —
    // ela é exposta à parte, com retry próprio, sem fingir fim de lista.
    isError: isError && !data,
    error: error as Error | null,
    isFetchingNextPage,
    isFetchNextPageError,
    
    // Filtros
    filters,
    setFilters,
    updateFilter,
    clearFilters,
    hasActiveFilters,
    
    // Ordenação
    sort,
    setSort,
    
    // Ações
    fetchNextPage,
    refetch,
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// HOOK ESPECIALIZADO: Vagas Urgentes
// ═══════════════════════════════════════════════════════════════════════════════

export function useVagasUrgentes(locationId: string, limit = 5) {
  return useQuery({
    queryKey: ['vagas-urgentes', locationId, limit],
    queryFn: () => VagasService.getVagasUrgentes(locationId, limit),
    staleTime: STALE_TIME,
    enabled: !!locationId,
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// HOOK ESPECIALIZADO: Vagas em Destaque
// ═══════════════════════════════════════════════════════════════════════════════

export function useVagasDestaque(locationId: string, limit = 6) {
  return useQuery({
    queryKey: ['vagas-destaque', locationId, limit],
    queryFn: () => VagasService.getVagasDestaque(locationId, limit),
    staleTime: STALE_TIME,
    enabled: !!locationId,
  });
}

// ═══════════════════════════════════════════════════════════════════════════════
// HOOK ESPECIALIZADO: Bairros com Vagas
// ═══════════════════════════════════════════════════════════════════════════════

export function useBairrosComVagas(locationId: string, locationIds?: string[]) {
  return useQuery({
    queryKey: ['bairros-vagas', locationId, locationIds],
    queryFn: () => VagasService.getBairrosComVagas(locationId, locationIds),
    staleTime: STALE_TIME * 2, // Cache mais longo
    enabled: !!locationId,
  });
}
