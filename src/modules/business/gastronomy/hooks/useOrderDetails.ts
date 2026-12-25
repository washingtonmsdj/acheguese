/**
 * useOrderDetails — Hook para buscar detalhes de um pedido
 *
 * SSOT: Consome OrderService do core/orders
 */

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { OrderService } from '@/modules/business/gastronomy/services/OrderService';
import { GastronomyOrderRealtimeService } from '@/modules/business/gastronomy/services/GastronomyOrderRealtimeService';

export function useOrderDetails(orderId: string) {
  const queryClient = useQueryClient();
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const invalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Query: Buscar pedido completo
  const { data: order, isLoading, error, refetch } = useQuery({
    queryKey: ['order', orderId],
    queryFn: async () => {
      const result = await OrderService.getOrder(orderId);
      if (result.error) throw new Error(result.error);
      return result.data;
    },
    enabled: !!orderId,
  });

  useEffect(() => {
    if (!orderId) return;

    const invalidateOrder = () => {
      if (invalidateTimerRef.current) {
        return;
      }
      invalidateTimerRef.current = setTimeout(() => {
        invalidateTimerRef.current = null;
        void queryClient.invalidateQueries({ queryKey: ['order', orderId] });
      }, 250);
    };

    const channel = GastronomyOrderRealtimeService.subscribeOrderDetails(
      orderId,
      invalidateOrder,
      (status) => {
        setIsRealtimeConnected(status === 'SUBSCRIBED');
      },
    );

    return () => {
      if (invalidateTimerRef.current) {
        clearTimeout(invalidateTimerRef.current);
        invalidateTimerRef.current = null;
      }
      setIsRealtimeConnected(false);
      void GastronomyOrderRealtimeService.removeChannel(channel);
    };
  }, [orderId, queryClient]);

  return {
    order,
    isLoading,
    error,
    refetch,
    isRealtimeConnected,
  };
}

