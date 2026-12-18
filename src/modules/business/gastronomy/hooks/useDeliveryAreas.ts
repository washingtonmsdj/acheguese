/**
 * useDeliveryAreas — Hook para gerenciar áreas de entrega
 *
 * SSOT: Consome DeliveryAreaService do core/delivery
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DeliveryAreaService, type DeliveryArea } from '@/core/business/services/GastronomyDeliveryAreaService';
import { toast } from 'sonner';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

export function useDeliveryAreas(businessId: string) {
  const queryClient = useQueryClient();

  // Query: Listar áreas
  const { data: areas, isLoading, error, isError, refetch } = useQuery({
    queryKey: ['delivery-areas', businessId],
    queryFn: async () => {
      const result = await DeliveryAreaService.listAreas(businessId);
      if (result.error) throw new Error(result.error);
      return result.data || [];
    },
    enabled: !!businessId,
  });

  // Mutation: Criar área
  const createAreaMutation = useMutation({
    mutationFn: async (input: {
      name: string;
      description?: string | null;
      delivery_fee: number;
      minimum_order_value?: number | null;
      estimated_time_min?: number;
    }) => {
      const result = await DeliveryAreaService.createArea({
        business_id: businessId,
        ...input,
      });
      if (result.error) throw new Error(result.error);
      return result.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['delivery-areas', businessId] });
      queryClient.invalidateQueries({ queryKey: ['delivery-summary', businessId] });
      toast.success('Área de entrega criada com sucesso!');
    },
    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao criar área. Tente novamente."));
    },
  });

  // Mutation: Atualizar área
  const updateAreaMutation = useMutation({
    mutationFn: async (input: {
      areaId: string;
      data: Partial<Omit<DeliveryArea, 'id' | 'business_id' | 'created_at' | 'updated_at'>>;
    }) => {
      const result = await DeliveryAreaService.updateArea(input.areaId, input.data);
      if (result.error) throw new Error(result.error);
      return result.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['delivery-areas', businessId] });
      queryClient.invalidateQueries({ queryKey: ['delivery-summary', businessId] });
      toast.success('Área atualizada com sucesso!');
    },
    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao atualizar área. Tente novamente."));
    },
  });

  // Mutation: Deletar área
  const deleteAreaMutation = useMutation({
    mutationFn: async (areaId: string) => {
      const result = await DeliveryAreaService.deleteArea(areaId);
      if (result.error) throw new Error(result.error);
      return result.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['delivery-areas', businessId] });
      queryClient.invalidateQueries({ queryKey: ['delivery-summary', businessId] });
      toast.success('Área deletada com sucesso!');
    },
    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao deletar área. Tente novamente."));
    },
  });

  // Mutation: Reordenar áreas
  const reorderAreasMutation = useMutation({
    mutationFn: async (areaIds: string[]) => {
      const result = await DeliveryAreaService.reorderAreas(businessId, areaIds);
      if (result.error) throw new Error(result.error);
      return result.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['delivery-areas', businessId] });
      toast.success('Áreas reordenadas com sucesso!');
    },
    onError: (error: Error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao reordenar áreas. Tente novamente."));
    },
  });

  return {
    areas,
    isLoading,
    error,
    isError,
    refetch,
    createArea: createAreaMutation.mutate,
    createAreaAsync: createAreaMutation.mutateAsync,
    updateArea: updateAreaMutation.mutate,
    updateAreaAsync: updateAreaMutation.mutateAsync,
    deleteArea: deleteAreaMutation.mutate,
    deleteAreaAsync: deleteAreaMutation.mutateAsync,
    reorderAreas: reorderAreasMutation.mutate,
    isCreating: createAreaMutation.isPending,
    isUpdating: updateAreaMutation.isPending,
    isDeleting: deleteAreaMutation.isPending,
    isReordering: reorderAreasMutation.isPending,
  };
}

