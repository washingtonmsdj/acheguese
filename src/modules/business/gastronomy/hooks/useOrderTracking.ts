/**
 * useOrderTracking - Hook para rastreamento de pedidos via delivery SSOT.
 *
 * Fronteira G134: este hook so conhece o snapshot minimo do vinculo
 * pedido<->entrega (OrderDeliveryTrackingSnapshot, projecao explicita
 * do OrderDeliveryLinkReadService) — nunca a linha completa da corrida.
 */

import { useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GastronomyOrderRealtimeService } from "@/modules/business/gastronomy/services/GastronomyOrderRealtimeService";
import {
  OrderDeliveryLinkService,
  type OrderDeliveryTrackingSnapshot,
} from "@/core/mobility/delivery/services/OrderDeliveryLinkService";
import { isOrderTrackingRealtimeMatch } from "@/core/mobility/delivery/services/orderDeliveryTrackingView";
import { isOpenRideStatus } from "@/core/mobility/core/RideLifecycleStatus";

/**
 * Resumo publico do entregador que a superficie de tracking sabe exibir
 * (nome/telefone/avatar do cartao do entregador). A projecao por pedido
 * do read service NAO carrega o campo hoje (a fronteira exclui contato
 * e GPS do entregador de proposito): sem enriquecimento, o campo fica
 * ausente e a superficie cai nos rotulos genericos. O contrato de
 * exibicao e travado por OrderTrackingSurface.spec.tsx.
 */
export interface OrderTrackingDriverSummary {
  name?: string | null;
  phone?: string | null;
  profile?: { avatar_url?: string | null } | null;
}

export type OrderTrackingRide = OrderDeliveryTrackingSnapshot & {
  driver?: OrderTrackingDriverSummary | null;
};

export interface UseOrderTrackingResult {
  rideRequest: OrderTrackingRide | null;
  hasTracking: boolean;
  isActive: boolean;
  isLoading: boolean;
  error: Error | null;
  refetch: () => Promise<unknown>;
}

export function useOrderTracking(
  orderId: string,
  options: { enabled?: boolean } = {},
): UseOrderTrackingResult {
  const enabled = options.enabled ?? true;
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => ["order-tracking", orderId] as const, [orderId]);
  const invalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    data: rideRequest,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () => OrderDeliveryLinkService.getTrackingSnapshotByOrderId(orderId),
    enabled: Boolean(orderId) && enabled,
    staleTime: 10000,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return 15000;
      return isOpenRideStatus(data.status) ? 15000 : false;
    },
  });

  useEffect(() => {
    if (!orderId || !enabled) return;

    const channel = GastronomyOrderRealtimeService.subscribeOrderTracking(orderId, (payload) => {
      // O vinculo pedido<->entrega aceita gastronomy e business
      // (orderDeliveryLinkSource); o match fail-closed vive no puro
      // compartilhado — antes so "gastronomy" invalidava e o tracking
      // do pedido da empresa nunca reagia ao realtime.
      if (isOrderTrackingRealtimeMatch(payload, orderId)) {
        if (!invalidateTimerRef.current) {
          invalidateTimerRef.current = setTimeout(() => {
            invalidateTimerRef.current = null;
            void queryClient.invalidateQueries({ queryKey });
          }, 250);
        }
      }
    });

    return () => {
      if (invalidateTimerRef.current) {
        clearTimeout(invalidateTimerRef.current);
        invalidateTimerRef.current = null;
      }
      void GastronomyOrderRealtimeService.removeChannel(channel);
    };
  }, [enabled, orderId, queryClient, queryKey]);

  const hasTracking = Boolean(rideRequest);
  const isActive = Boolean(rideRequest && isOpenRideStatus(rideRequest.status));

  return {
    rideRequest: rideRequest ?? null,
    hasTracking,
    isActive,
    isLoading,
    error: error as Error | null,
    refetch,
  };
}
