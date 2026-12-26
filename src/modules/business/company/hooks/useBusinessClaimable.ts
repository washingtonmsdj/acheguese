import { useQuery } from "@tanstack/react-query";

import { BusinessClaimService } from "@/core/business/services/BusinessClaimService";

const TEN_MINUTES = 10 * 60 * 1000;

/**
 * A empresa ainda não tem responsável? `null` enquanto não há resposta certa:
 * consulta que falha não vira convite para assumir nem tira nada da página.
 */
export function useBusinessClaimable(businessId: string | null | undefined): {
  isClaimable: boolean | null;
  isChecking: boolean;
} {
  const { data, isLoading } = useQuery({
    queryKey: ["business-claimable", businessId],
    queryFn: () => BusinessClaimService.isClaimable(businessId ?? ""),
    enabled: Boolean(businessId),
    staleTime: TEN_MINUTES,
    retry: 1,
  });
  return { isClaimable: data ?? null, isChecking: isLoading };
}
