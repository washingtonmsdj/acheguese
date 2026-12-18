import { useCallback } from "react";
import { pricingService } from "@/core/pricing/instance";
import type { PricingRule } from "@/core/pricing/types";
import { usePricingRead } from "./usePricingRead";

export function usePricingRules() {
  const fetcher = useCallback(
    () => pricingService.listRules(true), // Incluir inativas
    [],
  );
  const { data: rules, loading, refreshing, error, refetch } =
    usePricingRead<PricingRule>(fetcher, "Erro ao carregar regras");

  return { rules, loading, refreshing, error, refetch };
}
