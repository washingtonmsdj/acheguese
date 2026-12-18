import { useCallback, useEffect, useRef, useState } from "react";
import {
  getRealtimeMetrics,
  subscribeToMetrics,
} from "@/core/admin/services/admin.queries";
import { logger } from "@/shared/utils/logger";
import type {
  ActiveRide,
  OnlineDriver,
  RealtimeMetrics,
} from "@/core/admin/services/types";

export type { ActiveRide, OnlineDriver, RealtimeMetrics };

interface UseRealtimeMetricsReturn {
  metrics: RealtimeMetrics | null;
  activeRides: ActiveRide[];
  onlineDrivers: OnlineDriver[];
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  /**
   * Verdadeiro somente após uma leitura confirmada com sucesso; volta a
   * falso quando a leitura mais recente falha. Não existe conexão realtime
   * aqui: `subscribeToMetrics` é polling de 30s (admin.queries), então o
   * badge nunca pode nascer "conectado" antes de medir.
   */
  isConnected: boolean;
}

export function useRealtimeMetrics(): UseRealtimeMetricsReturn {
  const [metrics, setMetrics] = useState<RealtimeMetrics | null>(null);
  const [activeRides, setActiveRides] = useState<ActiveRide[]>([]);
  const [onlineDrivers, setOnlineDrivers] = useState<OnlineDriver[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  // Polling, refetch manual e a carga inicial podem se sobrepor: só a
  // leitura mais recente pode escrever estado. Resposta velha (sucesso ou
  // erro) nunca sobrescreve métrica nova nem apaga um sucesso confirmado.
  const requestSeqRef = useRef(0);

  const fetchMetrics = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    try {
      const data = await getRealtimeMetrics();
      if (seq !== requestSeqRef.current) return;
      setMetrics(data.metrics);
      setActiveRides(data.activeRides);
      setOnlineDrivers(data.onlineDrivers);
      // O erro só sai com sucesso confirmado: limpar no início do retry
      // deixava o dashboard em branco (sem métricas, sem loading, sem erro).
      setError(null);
      setIsConnected(true);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      logger.error("useRealtimeMetrics: Erro ao buscar métricas", err);
      setError(
        err instanceof Error
          ? err
          : new Error("Falha ao buscar métricas em tempo real"),
      );
      setIsConnected(false);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchMetrics();

    // Fonte única de atualização periódica: subscribeToMetrics já agenda o
    // polling de 30s. Um segundo setInterval aqui duplicava cada leitura.
    const unsubscribe = subscribeToMetrics(() => {
      void fetchMetrics();
    });

    return () => {
      // Invalida qualquer leitura em voo para não escrever após o unmount.
      requestSeqRef.current += 1;
      unsubscribe();
    };
  }, [fetchMetrics]);

  return {
    metrics,
    activeRides,
    onlineDrivers,
    loading,
    error,
    refetch: fetchMetrics,
    isConnected,
  };
}
