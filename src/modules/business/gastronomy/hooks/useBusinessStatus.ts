/**
 * useBusinessStatus — Hook para verificar status de abertura
 *
 * SSOT: Consome BusinessHoursService do core/business
 */

import { useQuery } from '@tanstack/react-query';
import { BusinessHoursService } from '@/core/business';

export function useBusinessStatus(businessId: string) {
  const { data: status, isLoading, error, refetch } = useQuery({
    queryKey: ['business-status', businessId],
    queryFn: async () => {
      const result = await BusinessHoursService.getStatus(businessId);
      if (result.error) throw new Error(result.error);
      return result.data;
    },
    enabled: !!businessId,
    refetchInterval: 60000, // Refetch a cada 1 minuto
  });

  return {
    // Loading/erro/desabilitado/sem retorno = desconhecido, nao fechado.
    isOpen: status?.isOpen ?? null,
    nextOpening: status?.nextOpening ?? null,
    isLoading,
    error,
    refetch,
  };
}
