import { useQuery } from "@tanstack/react-query";
import { ClassifiedsService, mapToClassificadoList } from "@/core/classifieds/services";
import {
  useModuleTerritoryFilter,
  type ModuleTerritoryUiFilter,
} from "@/core/location/hooks/useModuleTerritoryFilter";
import {
  isTerritoryFilterReady,
  territoryFilterKey,
} from "@/core/location/hooks/useTerritoryFilter";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import type { ClassifiedData } from "../services/types";
import {
  matchesClassifiedDonation,
  matchesClassifiedPrice,
  matchesClassifiedSearch,
  normalizeClassifiedPriceRange,
  sortClassifieds,
} from "../services/classifieds.filters";
import type { TerritoryFilter } from "@/core/location/types";
import { CLASSIFIED_STATUS } from "../constants/statuses";
export interface ClassificadoWithVendedor {
  id: string;
  public_id: string;
  slug: string;
  titulo: string;
  descricao: string;
  preco: number | null;
  categoria: string;
  subcategoria?: string | null;
  condition?: string; // novo | seminovo | usado
  aceita_troca?: boolean;
  entrega_disponivel?: boolean;
  fotos: string[];
  status: string;
  bairro: string;
  location_id?: string;
  seller_id?: string;
  latitude?: number | null;
  longitude?: number | null;
  created_at: string;
  updated_at?: string;
  // Dados para construir URL canônica
  geographic_path?: string;
  category_slug?: string;
  subcategory_slug?: string;
  vendedor: {
    id: string;
    nome: string;
    avatar_url: string | null;
    rating?: number;
  } | null;
}

interface UseClassificadosOptions {
  enabled?: boolean;
  filters?: {
    category?: string;
    search?: string;
    sortBy?: string;
    sortOrder?: string;
    priceMin?: number;
    priceMax?: number;
    onlyDonations?: boolean;
  };
  /** Território resolvido pela rota — passar quando dentro de TerritorialLayout */
  routeResolved?: ResolvedTerritory | null;
  /** IDs dos membros ativos do grupo (quando routeResolved.kind === 'group') */
  activeMemberIds?: string[];
  territoryFilter?: TerritoryFilter;
  uiTerritoryFilter?: ModuleTerritoryUiFilter;
}

export function useClassificados(options: UseClassificadosOptions = {}) {
  const { filters, routeResolved, activeMemberIds } = options;

  // Filtro territorial canônico — suporta location e group
  const moduleTerritory = useModuleTerritoryFilter({
    routeResolved,
    activeMemberIds,
    uiFilter: options.uiTerritoryFilter,
  });
  const filter = options.territoryFilter ?? moduleTerritory.territoryFilter;
  const filterReady = isTerritoryFilterReady(filter);
  const filterKey = territoryFilterKey(filter);

  const query = useQuery({
    // filterKey garante invalidação correta ao trocar de território
    queryKey: ["classificados", filterKey, filters],
    queryFn: async () => {
      // Erro do backend PROPAGA (query.error): converter falha em []
      // fazia "Anúncios Relacionados" sumir em silêncio, indistinguível
      // de "não há relacionados" (resíduo onda 280). Quem consome
      // decide o estado honesto de erro vs. vazio real.
      const data = await ClassifiedsService.queries.getAllClassifieds(filter);

      // Vitrine publica (onda 298B): so ACTIVE. getAllClassifieds
      // segue amplo (URL do detalhe alcanca vendido/pending do dono).
      let filtered = data.filter(
        (item) => item.status === CLASSIFIED_STATUS.ACTIVE,
      );

      if (filters?.category) {
        filtered = filtered.filter((item) => item.category === filters.category);
      }

      if (filters?.search) {
        filtered = filtered.filter((item) =>
          matchesClassifiedSearch(item, filters.search!),
        );
      }

      if (filters?.onlyDonations) {
        filtered = filtered.filter((item) =>
          matchesClassifiedDonation(item.price, true),
        );
      }

      const priceRange = normalizeClassifiedPriceRange(
        filters?.priceMin,
        filters?.priceMax,
      );
      if (priceRange.priceMin !== undefined || priceRange.priceMax !== undefined) {
        filtered = filtered.filter((item) =>
          matchesClassifiedPrice(item.price, priceRange),
        );
      }

      // Onda 292B: sortBy era ignorado — ordena de verdade (SSOT puro).
      return mapToClassificadoList(
        sortClassifieds(filtered as ClassifiedData[], filters?.sortBy),
      ) as ClassificadoWithVendedor[];
    },
    enabled: options.enabled ?? true, // Sempre executa por padrao - filtro territorial e opcional
  });

  return {
    classificados: query.data || [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    /** Filtro territorial ativo */
    filter,
    /** Indica se há filtro territorial ativo */
    hasTerritory: filterReady,
  };
}
