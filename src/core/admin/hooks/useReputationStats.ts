/**
 * Hook para estatísticas de reputação
 *
 * ✅ SSOT - Usa AdminService
 * Erro nao vira estatistica zerada: stats fica null e error e exposto
 * para a UI mostrar falha + retry.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { getReputationStats } from "@/core/admin/services/admin.queries";
import { logger } from "@/shared/utils/logger";
import type { ReputationStats } from "@/core/admin/services/types";

// Re-export type for convenience
export type { ReputationStats };

export function useReputationStats() {
  const [stats, setStats] = useState<ReputationStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const requestRef = useRef(0);

  const loadStats = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    try {
      const data = await getReputationStats();
      if (request !== requestRef.current) return;
      setStats(data);
      setError(null);
    } catch (err) {
      if (request !== requestRef.current) return;
      logger.error("useReputationStats: Error loading stats", err);
      setError(err instanceof Error ? err : new Error("Erro ao carregar estatísticas"));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
    return () => {
      requestRef.current += 1;
    };
  }, [loadStats]);

  return { stats, loading, error, refetch: loadStats };
}
