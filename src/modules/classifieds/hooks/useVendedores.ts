/**
 * Hook para listar vendedores com anuncios ativos
 */

import { useQuery } from "@tanstack/react-query";
import { ClassifiedsService } from "@/core/classifieds/services";
import { useModuleTerritoryFilter } from "@/core/location/hooks/useModuleTerritoryFilter";
import { territoryFilterKey } from "@/core/location/hooks/useTerritoryFilter";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import type { TerritoryFilter } from "@/core/location/types";
import { matchesSellerSearch } from "@/core/classifieds/services/classifieds.filters";

export interface VendedorWithAds {
  id: string;
  name: string;
  avatar_url: string | null;
  territory_name: string;
  active_ads_count: number;
  featured_ads: {
    id: string;
    title: string;
    price: number | null;
    photos: string[];
  }[];
}

export interface UseVendedoresOptions {
  routeResolved?: ResolvedTerritory | null;
  activeMemberIds?: string[];
  search?: string;
  territoryFilter?: TerritoryFilter;
}

export function useVendedores(options: UseVendedoresOptions = {}) {
  const { routeResolved, activeMemberIds, search } = options;
  const moduleTerritory = useModuleTerritoryFilter({ routeResolved, activeMemberIds });
  const filter = options.territoryFilter ?? moduleTerritory.territoryFilter;
  const filterKey = territoryFilterKey(filter);

  const query = useQuery({
    queryKey: ["vendedores", filterKey, search],
    queryFn: async () => {
      // Onda 279: sem catch virando [] — erro sobe pro estado da query
      // e a pagina distingue falha de "nenhum vendedor".
      const sellers = await ClassifiedsService.queries.getSellersWithAds(filter);
      let result: VendedorWithAds[] = sellers.map((s) => ({
        id: s.id,
        name: s.name,
        avatar_url: s.avatar_url,
        territory_name: s.territory_name,
        active_ads_count: s.active_ads_count,
        featured_ads: s.featured_ads.map((ad) => ({
          id: ad.id,
          title: ad.title,
          price: ad.price,
          photos: ad.photos || [],
        })),
      }));

      if (search) {
        result = result.filter((v) => matchesSellerSearch(v, search));
      }

      return result;
    },
  });

  return {
    vendedores: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
