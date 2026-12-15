import { useQuery } from "@tanstack/react-query";
import { BusinessService, BusinessNotFoundError } from "@/core/business/services/BusinessService";
import type { Business } from "@/core/business/types";
import { isValidUUID } from "@/shared/utils/validation";

interface UseBusinessResult {
  business: Business | null;
  isLoading: boolean;
  error: Error | null;
  notFound: boolean;
  retry: () => void;
}

/**
 * SSOT hook for fetching a business by UUID or slug.
 */
export function useBusiness(idOrSlug: string): UseBusinessResult {
  const query = useQuery({
    queryKey: ["business", idOrSlug],
    queryFn: async () => {
      if (!idOrSlug) {
        throw new Error("ID ou slug é obrigatório");
      }

      if (isValidUUID(idOrSlug)) {
        return BusinessService.getBusinessById(idOrSlug);
      }

      const slugData = await BusinessService.getBusinessBySlug(idOrSlug);
      if (!slugData) {
        throw new BusinessNotFoundError();
      }

      return BusinessService.getBusinessById(slugData.id);
    },
    enabled: Boolean(idOrSlug),
    staleTime: 5 * 60 * 1000,
    retry: 2,
  });

  const error = query.error
    ? query.error instanceof Error
      ? query.error
      : new Error(String(query.error))
    : null;

  return {
    business: query.data || null,
    isLoading: query.isLoading,
    error,
    notFound: error instanceof BusinessNotFoundError,
    retry: () => { void query.refetch(); },
  };
}
