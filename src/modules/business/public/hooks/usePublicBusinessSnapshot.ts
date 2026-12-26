import { useQuery } from "@tanstack/react-query";
import { PublicBusinessSnapshotService } from "../services/PublicBusinessSnapshotService";
import type { PublicSlugRouteParams } from "@/core/business/types/publicSnapshots";
import { useAuthenticatedBusinessContact } from "./useAuthenticatedBusinessContact";

const FIVE_MINUTES = 5 * 60 * 1000;

export function usePublicBusinessSnapshot(params: Partial<PublicSlugRouteParams>) {
  const hasRoute = Boolean(
    params.state && params.city && params.slug,
  );

  const query = useQuery({
    queryKey: ["public-business-snapshot", params.state, params.city, params.territorySlug, params.slug],
    queryFn: () =>
      PublicBusinessSnapshotService.getByTerritorySlug(params as PublicSlugRouteParams),
    enabled: hasRoute,
    staleTime: FIVE_MINUTES,
  });

  const { data, isContactLoading } = useAuthenticatedBusinessContact(query.data);

  return {
    data,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    isContactLoading,
  };
}
