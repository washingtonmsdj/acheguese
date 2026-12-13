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

export interface UseBusinessOrdersResult {
  orders: BusinessOrderListItem[];
  rawOrders: OrderRecord[];
  isLoading: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
}

export function useBusinessOrders(
  businessId: string | null | undefined,
  options: { enabled?: boolean } = {},
): UseBusinessOrdersResult {
  const enabled = (options.enabled ?? true) && Boolean(businessId);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["business-orders", businessId] as const,
    queryFn: async () => {
      const result = await OrderDeliverySSOTService.listOrdersBySource(
        "business",
        businessId as string,
        { limit: 100 },
      );
      if (!result.success || !result.data) {
        throw new Error("business-orders-load-failed");
      }
      return result.data;
    },
    enabled,
    staleTime: 15000,
  });

  const rawOrders = data ?? [];

  return {
    orders: rawOrders.map(resolveBusinessOrderListItem),
    rawOrders,
    isLoading,
    isError,
    refetch,
  };
}
