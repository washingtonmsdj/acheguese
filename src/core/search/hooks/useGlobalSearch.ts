import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import type {
  SearchBucket,
  SearchFilters,
  SearchHistoryScope,
  SearchResults,
} from "../contracts";
import { SearchService } from "../services/SearchService";

interface UseGlobalSearchOptions {
  enabled?: boolean;
  historyScope?: SearchHistoryScope;
  providerBuckets?: readonly SearchBucket[];
}

const EMPTY_SEARCH_PROVIDER_BUCKETS: readonly SearchBucket[] = [];

export function useGlobalSearch(
  initialQuery = "",
  initialFilters: SearchFilters = {},
  options: UseGlobalSearchOptions = {},
) {
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [filters, setFilters] = useState<SearchFilters>(initialFilters);
  const historyScope = options.historyScope ?? "global";
  const providerBuckets =
    options.providerBuckets ?? EMPTY_SEARCH_PROVIDER_BUCKETS;
  const providerBucketKey = providerBuckets.join(",");
  const [history, setHistory] = useState<string[]>(() =>
    SearchService.getSearchHistory(historyScope),
  );

  useEffect(() => {
    setHistory(SearchService.getSearchHistory(historyScope));
  }, [historyScope]);

  // Histórico só registra busca executável: com a busca desabilitada
  // (território resolvendo) ou sem bucket autorizado, nenhum provider
  // roda — gravar afirmaria uma busca que não houve. Ao habilitar, o
  // efeito redispara e o termo atual é registrado.
  const canRecordHistory =
    (options.enabled ?? true) && providerBuckets.length > 0;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const normalizedQuery = query.trim();
      setDebouncedQuery(normalizedQuery);
      if (normalizedQuery.length < 2 || !canRecordHistory) return;

      SearchService.saveSearchHistory(normalizedQuery, historyScope);
      setHistory(SearchService.getSearchHistory(historyScope));
    }, 300);

    return () => window.clearTimeout(timer);
  }, [canRecordHistory, historyScope, query]);

  const {
    data: results,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      "global-search",
      debouncedQuery,
      filters,
      providerBucketKey,
    ],
    queryFn: ({ signal }) =>
      SearchService.search(debouncedQuery, filters, {
        signal,
        providerBuckets,
      }),
    enabled: (options.enabled ?? true) && debouncedQuery.length >= 2,
    staleTime: 5 * 60 * 1000,
  });

  const suggestions = SearchService.getSearchSuggestions(
    providerBuckets,
    history,
  );

  const clearQuery = useCallback(() => {
    setQuery("");
    setDebouncedQuery("");
  }, []);

  const updateFilters = useCallback((newFilters: Partial<SearchFilters>) => {
    setFilters((previous) => ({ ...previous, ...newFilters }));
  }, []);

  const clearHistory = useCallback(() => {
    SearchService.clearSearchHistory(historyScope);
    setHistory([]);
  }, [historyScope]);

  return {
    query,
    setQuery,
    filters,
    updateFilters,
    results:
      results ??
      ({
        documents: [],
        communities: [],
        businesses: [],
        professionals: [],
        opportunities: [],
        classifieds: [],
        events: [],
        posts: [],
        coupons: [],
        total: 0,
        failedBuckets: [],
        truncatedBuckets: [],
      } as SearchResults),
    isLoading,
    error,
    clearQuery,
    refetch,
    suggestions,
    history,
    clearHistory,
  };
}
