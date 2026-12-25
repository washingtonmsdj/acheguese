/**
 * useBusinessOrders - Lista de pedidos da empresa (orders com
 * source_type = "business" e source_id = id da empresa).
 *
 * Primeira tela a consumir OrderDeliverySSOTService.listOrdersBySource:
 * a empresa ve os propios pedidos e acompanha a entrega de cada um
 * (useBusinessOrderDeliveryTracking no detalhe). Erro da leitura vira
 * estado de erro honesto na tela, sem vazar a mensagem crua do banco.
 */

import { useQuery } from "@tanstack/react-query";
import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";
import {
  resolveBusinessOrderListItem,
  type BusinessOrderListItem,
} from "@/core/mobility/delivery/services/businessOrderView";
import type { OrderRecord } from "@/core/mobility/delivery/order/types";

/** Teto da lista exibida; fonte unica do limite (hook + tela). */
export const BUSINESS_ORDERS_PAGE_LIMIT = 100;

export interface UseBusinessOrdersResult {
  orders: BusinessOrderListItem[];
  rawOrders: OrderRecord[];
  /**
   * true somente quando a leitura provou existir pedido alem do teto
   * (sentinela limit+1): a lista e uma amostra dos mais recentes, nunca
   * o historico completo afirmado em silencio.
   */
  isTruncated: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
}

export function useBusinessOrders(
  businessId: string | null | undefined,
  options: { enabled?: boolean } = {},
): UseBusinessOrdersResult {
  // Identidade em branco nao e "empresa sem pedidos": sem id provado a
  // leitura nem acontece, entao o estado e erro (fail-closed), nunca a
  // lista vazia que a tela afirmaria como fato. So o opt-out explicito
  // do chamador (enabled: false) nao e falha.
  const normalizedBusinessId =
    typeof businessId === "string" ? businessId.trim() : "";
  const wantsQuery = options.enabled ?? true;
  const missingIdentity = wantsQuery && normalizedBusinessId.length === 0;
  const enabled = wantsQuery && !missingIdentity;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["business-orders", normalizedBusinessId] as const,
    queryFn: async () => {
      const result = await OrderDeliverySSOTService.listOrdersBySource(
        "business",
        normalizedBusinessId,
        // Sentinela: pede 1 alem do teto para PROVAR truncamento.
        // Com limit == teto, exatamente 100 pedidos e 101+ sao
        // indistinguiveis e a tela afirmaria historico completo.
        { limit: BUSINESS_ORDERS_PAGE_LIMIT + 1 },
      );
      if (!result.success || !Array.isArray(result.data)) {
        throw new Error("business-orders-load-failed");
      }
      return result.data;
    },
    enabled,
    staleTime: 15000,
  });

  const fetched = data ?? [];
  const isTruncated = fetched.length > BUSINESS_ORDERS_PAGE_LIMIT;
  const rawOrders = isTruncated
    ? fetched.slice(0, BUSINESS_ORDERS_PAGE_LIMIT)
    : fetched;

  return {
    orders: rawOrders.map(resolveBusinessOrderListItem),
    rawOrders,
    isTruncated,
    isLoading: missingIdentity ? false : isLoading,
    isError: isError || missingIdentity,
    refetch,
  };
}
