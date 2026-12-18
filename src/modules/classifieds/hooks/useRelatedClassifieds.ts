import { useInfiniteQuery } from "@tanstack/react-query";
import { useModuleTerritoryFilter } from "@/core/location/hooks/useModuleTerritoryFilter";
import { territoryFilterKey } from "@/core/location/hooks/useTerritoryFilter";
import {
  getRelatedClassifiedsPage,
  mapToClassificadoList,
  type RelatedClassifiedsCursor,
} from "@/core/classifieds/services";
import type { ClassificadoWithVendedor } from "@/core/classifieds/hooks/useClassificados";
import { appendRelatedItems } from "@/shared/utils/relatedPagination";

export const RELATED_CLASSIFIEDS_PAGE_SIZE = 4;

/**
 * Onda 282 — relacionados do detalhe com cursor + carregar mais.
 * Total honesto = count exact da primeira página; erro de leitura
 * propaga (error ≠ lista vazia) para a UI oferecer retry.
 */
export function useRelatedClassifieds(options: {
  category?: string | null;
  excludeId?: string | null;
}) {
  const { territoryFilter } = useModuleTerritoryFilter({});
  const filterKey = territoryFilterKey(territoryFilter);
  const category = options.category?.trim() || null;
  const excludeId = options.excludeId ?? null;

  const query = useInfiniteQuery({
    queryKey: ["classificados-relacionados", filterKey, category, excludeId],
    enabled: Boolean(category),
    initialPageParam: null as RelatedClassifiedsCursor | null,
    queryFn: async ({ pageParam }) => {
      const page = await getRelatedClassifiedsPage({
        category,
        excludeId,
        filter: territoryFilter,
        cursor: pageParam,
        limit: RELATED_CLASSIFIEDS_PAGE_SIZE,
      });
      return {
        ...page,
        items: mapToClassificadoList(page.items) as ClassificadoWithVendedor[],
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const pages = query.data?.pages ?? [];
  const relacionados = pages.reduce<ClassificadoWithVendedor[]>(
    (acc, page) => appendRelatedItems(acc, page.items, (item) => item.id),
    [],
  );

  return {
    relacionados,
    /** Total do conjunto (count exact da 1ª página); null = desconhecido. */
    total: pages[0]?.total ?? null,
    isLoading: query.isLoading,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    error: query.error,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
  };
}
