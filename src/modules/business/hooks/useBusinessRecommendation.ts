import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { BusinessRecommendationService } from '@/core/business/services/BusinessRecommendationService';
import { logger } from '@/shared/utils/logger';

const recommendationKeys = {
  check: (businessId: string, userId: string) =>
    ['business-recommendation', 'check', businessId, userId] as const,
};

export function useBusinessRecommendation(businessId: string | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;

  const {
<<<<<<< ours
    data: isRecommended = false,
<<<<<<< ours
    isPending: isCheckPending,
    isError: recommendationError,
    refetch: refetchRecommendation,
=======
    isError: checkFailed,
    isFetching: checkFetching,
    refetch: refetchCheck,
>>>>>>> theirs
=======
    data: provenIsRecommended,
    error: recommendationError,
    isFetching: isCheckingRecommendation,
    refetch: refetchRecommendation,
>>>>>>> theirs
  } = useQuery({
    queryKey: recommendationKeys.check(businessId || '', userId || ''),
    queryFn: async () => {
      if (!businessId || !userId) return false;
      return BusinessRecommendationService.isRecommendedByUser(businessId, userId);
    },
    enabled: Boolean(businessId && userId),
    staleTime: 30 * 1000,
  });

  // Tri-estado honesto: anonimo e false conhecido; logado sem leitura
  // provada (loading/erro/sem empresa) e null = desconhecido, nunca
  // "nao recomendado" presumido.
  const isRecommended: boolean | null = !userId
    ? false
    : (provenIsRecommended ?? null);

  const { mutateAsync: toggleMutation, isPending } = useMutation({
    mutationFn: async () => {
      if (!businessId || !userId) {
        throw new Error('Usuario ou empresa indisponivel para recomendacao');
      }
      return BusinessRecommendationService.toggleRecommendation(businessId, userId);
    },
    onSuccess: (nextIsRecommended) => {
      if (!businessId || !userId) return;

      queryClient.setQueryData(
        recommendationKeys.check(businessId, userId),
        nextIsRecommended,
      );

      toast.success(
        nextIsRecommended
          ? 'Empresa recomendada com sucesso'
          : 'Recomendacao removida',
      );
    },
    onError: (error) => {
      logger.error('[useBusinessRecommendation] Error toggling recommendation', error);
      toast.error('Erro ao atualizar recomendacao');
    },
  });

  const checkEnabled = Boolean(businessId && userId);
  // Estado desconhecido (check pendente/falho) nao pode virar toggle:
  // alternaria o estado real na direcao oposta a exibida.
  const recommendationUnknown =
    checkEnabled && (isCheckPending || recommendationError);

  const toggleRecommendation = async (): Promise<boolean | null> => {
    if (!userId) {
      toast.error('Faca login para recomendar');
      return null;
    }
    if (recommendationUnknown) {
      toast.error('Nao foi possivel confirmar sua recomendacao. Tente novamente.');
      void refetchRecommendation();
      return null;
    }

    // Estado desconhecido (leitura falhou): nunca alternar as cegas, pois o
    // toggle inverteria uma recomendacao existente. Revalidar antes.
    if (checkFailed) {
      const retry = await refetchCheck();
      if (retry.isError) {
        toast.error('Nao foi possivel verificar sua recomendacao');
        return null;
      }
    }

    // Estado desconhecido ou escrita em voo: alternar as cegas
    // inverteria uma recomendacao existente contra a intencao do
    // clique. Fail-closed, revalidando a leitura.
    if (isRecommended === null || isPending) {
      toast.error('Nao foi possivel verificar sua recomendacao');
      void refetchRecommendation();
      return null;
    }

    return toggleMutation();
  };

  return {
    isRecommended,
<<<<<<< ours
    checkFailed,
    toggleRecommendation,
<<<<<<< ours
    loading: isPending || recommendationUnknown,
    recommendationError,
    refetchRecommendation,
=======
    loading: isPending || checkFetching,
>>>>>>> theirs
=======
    recommendationError,
    retryRecommendation: refetchRecommendation,
    toggleRecommendation,
    loading: isPending || isCheckingRecommendation,
>>>>>>> theirs
  };
}
