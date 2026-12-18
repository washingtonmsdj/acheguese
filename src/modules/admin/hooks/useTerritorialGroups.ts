/**
 * useTerritorialGroups
 *
 * Hook para gestão de grupos territoriais no admin.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  listAdminTerritorialGroups,
  TerritorialGroupService,
} from '@/core/territorial';
import { toast } from 'sonner';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import { resolveTerritorialGroupToggle } from "../components/TerritorialGroupForm.model";

const service = new TerritorialGroupService();

export function useTerritorialGroups() {
  const queryClient = useQueryClient();

  const {
    data: groups = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin', 'territorial-groups'],
    queryFn: listAdminTerritorialGroups,
    retry: 1,
  });

  const toggleStatus = useMutation({
    mutationFn: async ({ groupId, currentStatus }: { groupId: string; currentStatus: string }) => {
      const action = resolveTerritorialGroupToggle(currentStatus);
      if (!action) {
        throw new Error(`Status do grupo desconhecido: ${currentStatus || '(vazio)'}`);
      }
      return action === 'deactivate'
        ? service.deactivateGroup(groupId)
        : service.activateGroup(groupId);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'territorial-groups'] });
      toast.success(
        variables.currentStatus === 'active'
          ? 'Grupo desativado com sucesso'
          : 'Grupo ativado com sucesso',
      );
    },
    onError: (error: unknown) => {
      const message =
        getFriendlyErrorMessage(error, 'Erro ao alterar status do grupo');
      toast.error(message);
    },
  });

  return {
    groups,
    isLoading,
    error: error instanceof Error ? error : null,
    refetch,
    togglingGroupId: toggleStatus.isPending ? toggleStatus.variables?.groupId ?? null : null,
    toggleStatus: (groupId: string, currentStatus: string) => {
      if (!resolveTerritorialGroupToggle(currentStatus)) {
        toast.error(
          `Status do grupo desconhecido (${currentStatus || 'vazio'}); recarregue a lista antes de alterar.`,
        );
        return;
      }
      toggleStatus.mutate({ groupId, currentStatus });
    },
  };
}
