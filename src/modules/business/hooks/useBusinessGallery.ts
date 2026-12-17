import { useQuery } from "@tanstack/react-query";
import { BusinessService } from "@/core/business/services/BusinessService";

interface UseBusinessGalleryReturn {
  gallery: string[];
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: () => void;
}

/**
 * Galeria publica. Mesmo padrao de useBusinessProducts/useBusinessReviews:
 * erro exposto (falha de consulta != galeria vazia), sem achatar em [].
 * Nao confundir com o homonimo de gestao em dashboard/hooks.
 */
export function useBusinessGallery(
  businessId: string | undefined,
): UseBusinessGalleryReturn {
  const query = useQuery({
    queryKey: ["business", "gallery", businessId || ""],
    queryFn: async () => {
      if (!businessId) return [];
      return await BusinessService.getGallery(businessId);
    },
    enabled: !!businessId,
    staleTime: 5 * 60 * 1000,
    retry: 2,
  });

  return {
    gallery: query.data || [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
