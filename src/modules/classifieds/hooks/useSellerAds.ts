/**
 * Hook para buscar anúncios de um vendedor específico
 */

import { useQuery } from "@tanstack/react-query";
import {
  ClassifiedsService,
  mapToClassificadoList,
} from "@/core/classifieds/services";

export function useSellerAds(sellerId: string | undefined, excludeId?: string) {
  const query = useQuery({
    queryKey: ["seller-ads", sellerId],
    queryFn: async () => {
      if (!sellerId) return [];
      const data = await ClassifiedsService.queries.getClassifiedsBySeller(sellerId);
      // Mapper SSOT (onda 295B) + cache por vendedor (onda 297B):
      // lista completa no cache, exclusao do atual na leitura —
      // excluir no queryFn servia a exclusao anterior ao navegar
      // entre anuncios do mesmo vendedor.
      return mapToClassificadoList(data);
    },
    enabled: !!sellerId,
  });

  return {
    sellerAds: (query.data || []).filter((item) => item.id !== excludeId),
    isLoading: query.isLoading,
    // Onda 280: erro nao e "vendedor sem outros anuncios".
    error: query.error,
    refetch: query.refetch,
  };
}
