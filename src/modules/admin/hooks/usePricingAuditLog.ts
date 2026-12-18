import { useCallback } from "react";
import { pricingService } from "@/core/pricing/instance";
import { usePricingRead } from "./usePricingRead";

export function usePricingAuditLog(limit: number = 20) {
  const fetcher = useCallback(
    () => pricingService.getAuditLog(limit),
    [limit],
  );
  const { data: logs, loading, refreshing, error, refetch } =
    usePricingRead<Record<string, unknown>>(
      fetcher,
      "Erro ao carregar auditoria",
    );

  return { logs, loading, refreshing, error, refetch };
}
