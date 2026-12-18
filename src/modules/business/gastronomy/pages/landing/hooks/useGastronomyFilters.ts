/**
 * Hook para gerenciar filtros de gastronomia
 *
 * Centraliza a logica de filtros da landing sem duplicar contratos do modulo.
 */

import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  type GastronomyBusinessFilters,
  type PriceRange,
} from '@/modules/business/gastronomy/types';
import { getCuisineLabel } from '@/modules/business/gastronomy/constants/cuisine';

export function useGastronomyFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState<GastronomyBusinessFilters>({});
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // Valor bruto do input (SSOT da URL): o campo controlado le daqui,
  // senao o trim come o espaco entre palavras ao digitar e a busca
  // multi-termo ("pizza hut") vira um termo so ("pizzahut").
  const searchInputValue = searchParams.get('q') ?? '';
  // Termo efetivo das queries/chips: normalizado (trim + espacos
  // repetidos colapsados) para casar o ilike e nao refazer a busca
  // a cada espaco digitado. So espacos = sem busca.
  const searchQuery = searchInputValue.trim().replace(/\s+/g, ' ');

  const setSearchQuery = useCallback(
    (value: string) => {
      setSearchParams(
        (current) => {
          const nextSearchParams = new URLSearchParams(current);
          if (value) {
            nextSearchParams.set('q', value);
          } else {
            nextSearchParams.delete('q');
          }
          return nextSearchParams;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleCuisineFilter = useCallback((cuisine: string) => {
    setFilters((current) => ({
      ...current,
      cuisine_type: cuisine || undefined,
    }));
  }, []);

  const handlePriceFilter = useCallback((price: string) => {
    setFilters((current) => ({
      ...current,
      price_range: price === 'todos' ? undefined : (price as PriceRange),
    }));
  }, []);

  const handleOpenNowFilter = useCallback(() => {
    setFilters((current) => ({
      ...current,
      is_open_now: current.is_open_now ? undefined : true,
    }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters({});
    setSearchQuery('');
  }, [setSearchQuery]);

  const hasActiveFilters = useMemo(
    () => Object.values(filters).some((value) => value !== undefined) || !!searchQuery,
    [filters, searchQuery],
  );

  const hasCuisineFilter = Boolean(filters.cuisine_type);
  const activeCuisineLabel = filters.cuisine_type
    ? getCuisineLabel(filters.cuisine_type)
    : null;

  return {
    filters,
    searchQuery,
    searchInputValue,
    showAdvancedFilters,
    hasActiveFilters,
    hasCuisineFilter,
    activeCuisineLabel,
    setFilters,
    setSearchQuery,
    setShowAdvancedFilters,
    handleCuisineFilter,
    handlePriceFilter,
    handleOpenNowFilter,
    clearFilters,
  };
}
