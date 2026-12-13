/**
 * useBusinessOrderDeliveryTracking - Acompanhamento da entrega de um
 * pedido de empresa (orders.source_type = "business").
 *
 * A leitura e a mesma SSOT do tracking de gastronomia
 * (OrderDeliveryLinkService.getTrackingSnapshotByOrderId, que desde a onda
 * entregas-2 resolve gastronomy + business). Enquanto a entrega esta
 * aberta, revalida a cada 15s — mesmo intervalo do useOrderTracking.
 * Entrega avulsa da empresa (source_id = business.id) nao e pedido e
 * nunca aparece aqui: a consulta e por orders.id.
 */

import { useQuery } from "@tanstack/react-query";
import { OrderDeliveryLinkService } from "@/core/mobility/delivery/services/OrderDeliveryLinkService";
import { isOpenRideStatus } from "@/core/mobility/core/RideLifecycleStatus";

export interface UseBusinessOrderDeliveryTrackingResult {
  ride: Awaited<ReturnType<typeof OrderDeliveryLinkService.getTrackingSnapshotByOrderId>>;
  hasTracking: boolean;
  isActive: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
}

export function useBusinessOrderDeliveryTracking(
  orderId: string | null | undefined,
  options: { enabled?: boolean } = {},
): UseBusinessOrderDeliveryTrackingResult {
  const enabled = (options.enabled ?? true) && Boolean(orderId);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["business-order-delivery-tracking", orderId] as const,
    queryFn: () => OrderDeliveryLinkService.getTrackingSnapshotByOrderId(orderId as string),
    enabled,
    staleTime: 10000,
    refetchInterval: (query) => {
      const ride = query.state.data;
      if (!ride) return 15000;
      return isOpenRideStatus(ride.status) ? 15000 : false;
    },
  });

  const ride = data ?? null;

  return {
    ride,
    hasTracking: Boolean(ride),
    isActive: Boolean(ride && isOpenRideStatus(ride.status)),
    isLoading,
    isError,
    refetch,
  };
}
