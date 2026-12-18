import { useQuery } from "@tanstack/react-query";
import { BusinessService } from "@/core/business/services/BusinessService";
<<<<<<< ours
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
=======
import type { Service } from "@/modules/business/types";
import { logger } from "@/shared/utils/logger";

export function useBusinessServices(businessId: string | undefined) {
  const [services, setServices] = useState<Service[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchServices() {
      if (!businessId) {
        setServices([]);
        setError(null);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);
      try {
        const data = await BusinessService.getServices(businessId);
        if (cancelled) return;
        // Colunas reais de `business_services`: business_id / is_active.
        setServices(
          data.map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description ?? null,
            price: item.price ?? null,
            duration: item.duration != null ? String(item.duration) : null,
            business_id: item.business_id,
            active: item.is_active,
          })),
        );
      } catch (err) {
        if (cancelled) return;
        // Erro ≠ vazio: expõe o erro em vez de fingir "sem serviços".
        logger.error("Erro na busca de serviços:", err);
        setServices([]);
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    fetchServices();
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  return { services, isLoading, error };
>>>>>>> theirs
}
