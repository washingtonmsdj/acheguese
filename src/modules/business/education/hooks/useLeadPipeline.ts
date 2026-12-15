import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { EducationService } from '../services';
import type { EducationLeadStatus } from '@/core/education';
import { isValidUUID } from '@/shared/utils/validation';

export interface PipelineMove {
  leadId: string;
  toStatus: EducationLeadStatus;
  lostReason?: string;
  ownerUserId?: string | null;
}

export function useLeadPipeline(profileId?: string) {
  const queryClient = useQueryClient();
  const hasValidProfileId = Boolean(profileId && isValidUUID(profileId));

  const summaryQuery = useQuery({
    queryKey: ['education', 'pipeline', profileId],
    queryFn: async () => {
      if (!hasValidProfileId || !profileId) return { total: 0, byStatus: {} as Record<string, number> };
      return EducationService.getLeadsPipelineSummary(profileId);
    },
    enabled: hasValidProfileId,
  });

  const moveMutation = useMutation({
    mutationFn: async (move: PipelineMove) => {
      const updated = await EducationService.moveLeadInPipeline(move);
      if (!updated) throw new Error('Falha ao mover lead no pipeline');
      return updated;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['education', 'leads', profileId] });
      queryClient.invalidateQueries({ queryKey: ['education', 'pipeline', profileId] });
    },
  });

  return {
    summary: summaryQuery.data,
    isLoading: summaryQuery.isLoading,
    isError: summaryQuery.isError,
    error: summaryQuery.error,
    refetch: summaryQuery.refetch,
    moveLead: moveMutation.mutateAsync,
    isMoving: moveMutation.isPending,
  };
}
