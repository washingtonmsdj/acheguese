import { useQuery } from "@tanstack/react-query";
import { BusinessService } from "@/core/business/services/BusinessService";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import type { Service } from "@/modules/business/types";

interface UseBusinessServicesReturn {
  services: Service[];
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: () => void;
}

/**
 * Projecao de apresentacao do item tipado do catalogo (fonte unica) para o
 * tipo publico Service. Nao remapear colunas do banco aqui: is_active e
 * duration ja vem traduzidos por businessCatalogService.listServices.
 * (O mapper anterior exigia profile_id/active/category, colunas que
 * business_services nao tem, e descartava todos os servicos.)
 */
export function toPublicService(
  item: BusinessCatalogItem,
  profileId: string,
): Service {
  return {
    id: item.id,
    name: item.name,
    description: item.description || null,
    price: item.price,
    duration: item.duration != null ? String(item.duration) : null,
    business_id: profileId,
    active: item.active,
    category: item.category,
    featured: false,
    image_url: item.image,
  };
}

/**
 * Servicos publicos. Mesmo padrao de useBusinessProducts/useBusinessReviews:
 * erro exposto (falha de consulta != nenhum servico), sem achatar em [].
 */
export function useBusinessServices(
  businessId: string | undefined,
): UseBusinessServicesReturn {
  const query = useQuery({
    queryKey: ["business", "services", businessId || ""],
    queryFn: async (): Promise<Service[]> => {
      if (!businessId) return [];
      const items = await BusinessService.getServices(businessId);
      return items.map((item) => toPublicService(item, businessId));
    },
    enabled: !!businessId,
    staleTime: 5 * 60 * 1000,
    retry: 2,
  });

  return {
    services: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
