import { useCallback, useEffect, useRef, useState } from "react";
import { logger } from "@/shared/utils/logger";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

/**
 * Leitura do painel de pricing (regras e auditoria) — SSOT dos dois hooks.
 *
 * Invariantes:
 * - Só a leitura mais recente pode confirmar estado: respostas de leituras
 *   sobrepostas que resolvem fora de ordem são descartadas (resposta velha
 *   nunca sobrescreve dado novo, erro tardio nunca apaga sucesso confirmado
 *   e sucesso velho nunca limpa erro novo).
 * - `loading` é só a carga inicial (sem leitura confirmada). Refetch mantém
 *   dados e erro visíveis até o ack da nova leitura — retry não apaga o erro
 *   nem faz os consumidores trocarem a lista confirmada por spinner.
 * - Erro mantém os dados já confirmados; sucesso limpa o erro.
 */
export function usePricingRead<T>(
  fetcher: () => Promise<T[]>,
  fallbackErrorMessage: string,
) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);
  const generationRef = useRef(0);
  const settledRef = useRef(false);

  const refetch = useCallback(async () => {
    const generation = ++generationRef.current;
    if (settledRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const result = await fetcherRef.current();
      if (generation !== generationRef.current) return;
      settledRef.current = true;
      setData(result);
      setError(null);
    } catch (err) {
      if (generation !== generationRef.current) return;
      settledRef.current = true;
      logger.error("Error fetching pricing data:", err);
      setError(getFriendlyErrorMessage(err, fallbackErrorMessage));
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [fallbackErrorMessage]);

  useEffect(() => {
    void refetch();
  }, [refetch, fetcher]);

  // Desmontar invalida qualquer leitura em voo.
  useEffect(
    () => () => {
      generationRef.current += 1;
    },
    [],
  );

  return { data, loading, refreshing, error, refetch };
}
