/**
 * useAdminTerritoryManagement
 *
 * Hook para gestão de visibilidade de territórios no seletor principal.
 * Controla metadata.is_selector_active em locations e territorial_groups.
 *
 * ✅ SSOT: Database → TerritorialManagementService → Hook → Component
 */
import { logger } from '@/shared/utils/logger';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RolloutService } from '@/core/rollout/services/RolloutService';
import { createRolloutRepository } from '@/core/rollout/repositories/createRolloutRepository';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { residenceService } from '@/core/residence/services/ResidenceService';
import { ModuleKey, RolloutStatus, RolloutSource } from '@/core/rollout/types';
import { communityRolloutService } from '@/core/community/services';
import {
  TerritorialManagementService,
  type VisibilityFlag,
  type TerritoryNode,
} from '@/core/territorial';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
// Re-export types for convenience
export type { VisibilityFlag, TerritoryNode };

type DistrictCommunityMetric = {
  residentsCount: number;
  isCommunityEnabled: boolean;
  source: RolloutSource;
};

type TerritoryManagementData = Awaited<
  ReturnType<typeof TerritorialManagementService.fetchTerritoryTree>
>;

export function useAdminTerritoryManagement() {
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'territory-management'],
    queryFn: () => TerritorialManagementService.fetchTerritoryTree(),
  });

  const districtIds =
    data?.locations
      ?.filter((location: TerritoryNode) => location.type === 'neighborhood' || location.type === 'district')
      .map((location: TerritoryNode) => location.id) ?? [];

  // Erro/carregamento das métricas são expostos: sem isso, falha virava mapa
  // vazio e a página inventava 0 moradores / comunidade desligada.
  const {
    data: districtCommunityMetrics = new Map<string, DistrictCommunityMetric>(),
    error: districtCommunityMetricsError,
    isLoading: isLoadingDistrictCommunityMetrics,
    refetch: refetchDistrictCommunityMetrics,
  } = useQuery({
    queryKey: ['admin', 'community-district-metrics', districtIds],
    enabled: districtIds.length > 0,
    queryFn: async () => {
      const rolloutService = new RolloutService(createRolloutRepository(), createLocationRepository());

      const [rollouts, residencesResult] = await Promise.all([
        Promise.all(
          districtIds.map(async (districtId) => {
            const effective = await rolloutService.getEffectiveRollout({
              module_key: ModuleKey.COMMUNITY,
              location_id: districtId,
            });
            return [districtId, effective.effective_rollout] as const;
          })
        ),
        residenceService.countPrimaryResidencesByLocationIds(districtIds),
      ]);

      const residentsCountByDistrict = residencesResult;

      const map = new Map<string, DistrictCommunityMetric>();
      for (const [districtId, rollout] of rollouts) {
        map.set(districtId, {
          residentsCount: residentsCountByDistrict.get(districtId) ?? 0,
          isCommunityEnabled: rollout.status === RolloutStatus.ACTIVE,
          source: rollout.source,
        });
      }

      return map;
    },
    staleTime: 60_000,
  });

  const toggleCommunityRolloutMutation = useMutation({
    mutationFn: async ({ districtId, enabled }: { districtId: string; enabled: boolean }) => {
      await communityRolloutService.setCommunityEnabled(districtId, enabled);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'community-district-metrics'] });
      toast.success('Rollout da comunidade atualizado para o bairro');
    },
    onError: (err: unknown) => {
      logger.error('Erro ao atualizar rollout de comunidade por bairro', err);
      toast.error(getFriendlyErrorMessage(err, 'Erro ao atualizar rollout da comunidade'));
    },
  });

  const toggleLocationMutation = useMutation({
    mutationFn: async ({ id, currentValue }: { id: string; currentValue: boolean }) => {
      logger.debug(`Toggle location ${id}: ${currentValue} -> ${!currentValue}`);

      const newValue = !currentValue;
      await TerritorialManagementService.toggleLocationSelector(id, newValue);

      logger.debug("Toggle location completed");
      return { id, newValue };
    },
    onMutate: async ({ id, currentValue }) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['admin', 'territory-management'] });

      // Snapshot previous value
      const previousData = queryClient.getQueryData<TerritoryManagementData>(['admin', 'territory-management']);

      // Optimistically update
      queryClient.setQueryData<TerritoryManagementData>(['admin', 'territory-management'], (old) => {
        if (!old) return old;

        return {
          ...old,
          locations: old.locations.map((loc: TerritoryNode) =>
            loc.id === id ? { ...loc, is_selector_active: !currentValue } : loc
          ),
        };
      });

      return { previousData };
    },
    onError: (err: unknown, variables, context) => {
      // Rollback on error
      if (context?.previousData) {
        queryClient.setQueryData(['admin', 'territory-management'], context.previousData);
      }
      logger.error("Toggle location mutation error", err);
      toast.error(getFriendlyErrorMessage(err, 'Erro ao atualizar visibilidade'));
    },
    onSuccess: () => {
      logger.debug("Toggle location mutation success; invalidating queries");

      // Pequeno delay para garantir que o banco foi atualizado
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['admin', 'territory-management'] });
        queryClient.invalidateQueries({ queryKey: ['selector-territories'] });
      }, 100);

      toast.success('Visibilidade no seletor atualizada');
    },
  });

  const toggleGroupMutation = useMutation({
    mutationFn: async ({ id, currentValue }: { id: string; currentValue: boolean }) => {
      logger.debug(`Toggle group ${id}: ${currentValue} -> ${!currentValue}`);

      const newValue = !currentValue;
      await TerritorialManagementService.toggleGroupSelector(id, newValue);

      logger.debug("Toggle group completed");
      return { id, newValue };
    },
    onMutate: async ({ id, currentValue }) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: ['admin', 'territory-management'] });

      // Snapshot previous value
      const previousData = queryClient.getQueryData<TerritoryManagementData>(['admin', 'territory-management']);

      // Optimistically update
      queryClient.setQueryData<TerritoryManagementData>(['admin', 'territory-management'], (old) => {
        if (!old) return old;

        return {
          ...old,
          groups: old.groups.map((grp: TerritoryNode) =>
            grp.id === id ? { ...grp, is_selector_active: !currentValue } : grp
          ),
        };
      });

      return { previousData };
    },
    onError: (err: unknown, variables, context) => {
      // Rollback on error
      if (context?.previousData) {
        queryClient.setQueryData(['admin', 'territory-management'], context.previousData);
      }
      logger.error("Toggle group mutation error", err);
      toast.error(getFriendlyErrorMessage(err, 'Erro ao atualizar visibilidade do grupo'));
    },
    onSuccess: () => {
      logger.debug("Toggle group mutation success; invalidating queries");

      // Pequeno delay para garantir que o banco foi atualizado
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['admin', 'territory-management'] });
        queryClient.invalidateQueries({ queryKey: ['selector-territories'] });
      }, 100);

      toast.success('Visibilidade do grupo no seletor atualizada');
    },
  });

  // Generic flag toggle (locations/groups) via mutation: antes era async solto
  // sem onError — falha virava rejeição não tratada e nenhum feedback ao admin.
  const toggleFlagMutation = useMutation({
    mutationFn: async ({
      entity,
      id,
      flag,
      currentValue,
    }: {
      entity: 'locations' | 'territorial_groups';
      id: string;
      flag: VisibilityFlag;
      currentValue: boolean;
    }) => {
      await TerritorialManagementService.updateMetadataFlag(entity, id, flag, !currentValue);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'territory-management'] });
      queryClient.invalidateQueries({ queryKey: ['selector-territories'] });
      toast.success('Visibilidade atualizada');
    },
    onError: (err: unknown) => {
      logger.error('Erro ao atualizar flag de visibilidade', err);
      toast.error(getFriendlyErrorMessage(err, 'Erro ao atualizar visibilidade'));
    },
  });

  const toggleLocationFlag = (id: string, flag: VisibilityFlag, currentValue: boolean) => {
    toggleFlagMutation.mutate({ entity: 'locations', id, flag, currentValue });
  };

  const toggleGroupFlag = (id: string, flag: VisibilityFlag, currentValue: boolean) => {
    toggleFlagMutation.mutate({ entity: 'territorial_groups', id, flag, currentValue });
  };

  return {
    locations: data?.locations || [],
    groups: data?.groups || [],
    groupMembers: data?.groupMembers || new Map(),
    isLoading,
    error,
    toggleLocationSelector: (id: string, currentValue: boolean) => {
      toggleLocationMutation.mutate({ id, currentValue });
    },
    toggleGroupSelector: (id: string, currentValue: boolean) => {
      toggleGroupMutation.mutate({ id, currentValue });
    },
    toggleLocationFlag,
    toggleGroupFlag,
    isToggling:
      toggleLocationMutation.isPending || toggleGroupMutation.isPending || toggleFlagMutation.isPending,
    districtCommunityMetrics,
    districtCommunityMetricsError,
    isLoadingDistrictCommunityMetrics,
    refetchDistrictCommunityMetrics,
    toggleCommunityRollout: (districtId: string, enabled: boolean) =>
      toggleCommunityRolloutMutation.mutate({ districtId, enabled }),
    isTogglingCommunityRollout: toggleCommunityRolloutMutation.isPending,
  };
}
