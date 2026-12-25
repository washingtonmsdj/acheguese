/**
 * Hook para estatísticas de reputação
 *
 * ✅ SSOT - Usa AdminService
 * Erro nao vira estatistica zerada: stats fica null e error e exposto
 * para a superficie mostrar erro honesto + retry.
 */

import { useState, useEffect, useCallback } from "react";
import { getReputationStats } from "@/core/admin/services/admin.queries";
import { logger } from "@/shared/utils/logger";
import type { ReputationStats } from "@/core/admin/services/types";

// Re-export type for convenience
export type { ReputationStats };

export function useReputationStats() {
  const [stats, setStats] = useState<ReputationStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getReputationStats();
      setStats(data);
    } catch (err) {
      logger.error("useReputationStats: Error loading stats", err);
      setStats(null);
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  return { stats, loading, error, refetch: loadStats };
}
