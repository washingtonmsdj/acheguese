import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/core/auth/hooks/useAuth';
import { BusinessFavoriteService } from '@/core/business/services/BusinessFavoriteService';
import { businessFavoriteKeys } from '@/core/favorites/businessFavoriteKeys';
import { logger } from '@/shared/utils/logger';

/**
 * Estado de favorito so e conhecido com leitura provada (ou anonimo, que nao
 * pode favoritar). Loading/erro nunca viram "nao favoritado": o toggle e
 * fail-closed e o sucesso so e anunciado quando o RPC confirma exatamente o
 * estado pedido.
 */
async function setFavoriteConfirmed(
  businessDataId: string,
  desired: boolean,
): Promise<boolean> {
  const confirmed = await BusinessFavoriteService.setFavorite(
    businessDataId,
    desired,
  );
  if (confirmed !== desired) {
    throw new Error(
      'O servidor nao confirmou o estado de favorito solicitado',
    );
  }
  return confirmed;
}

export function useCanonicalBusinessFavorite(
  businessDataId: string | undefined,
) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const enabled = Boolean(businessDataId && userId);

  const {
<<<<<<< ours
    data: isFavorite = false,
    isPending: isCheckPending,
    isError: favoriteError,
=======
    data,
    error: favoriteError,
    isLoading: favoriteLoading,
>>>>>>> theirs
    refetch: refetchFavorite,
  } = useQuery({
    queryKey: businessFavoriteKeys.status(userId || '', businessDataId || ''),
    queryFn: async () => {
      if (!businessDataId || !userId) return false;
      return BusinessFavoriteService.isFavorited(businessDataId);
    },
    enabled,
    staleTime: 30 * 1000,
  });

  // null = desconhecido (sem empresa, carregando ou erro sem dado provado).
  const isFavorite: boolean | null = !businessDataId
    ? null
    : !userId
      ? false
      : (data ?? null);

  const { mutateAsync: toggleMutation, isPending } = useMutation({
    mutationFn: async () => {
      if (!businessDataId || !userId || isFavorite === null) {
        throw new Error('Usuario ou empresa indisponivel para favorito');
      }

      return setFavoriteConfirmed(businessDataId, !isFavorite);
    },
    onSuccess: (nextIsFavorite) => {
      if (!businessDataId || !userId) return;

      queryClient.setQueryData(
        businessFavoriteKeys.status(userId, businessDataId),
        nextIsFavorite,
      );
      queryClient.setQueryData<string[]>(
        businessFavoriteKeys.ids(userId, [businessDataId]),
        (current = []) => {
          if (nextIsFavorite) {
            return current.includes(businessDataId)
              ? current
              : [...current, businessDataId];
          }

          return current.filter((id) => id !== businessDataId);
        },
      );
      queryClient.invalidateQueries({ queryKey: businessFavoriteKeys.all });

      toast.success(
        nextIsFavorite
          ? 'Adicionado aos favoritos'
          : 'Removido dos favoritos',
      );
    },
    onError: (error) => {
      logger.error('[useCanonicalBusinessFavorite] Error toggling favorite', error);
      toast.error('Erro ao atualizar favorito');
    },
  });

  const checkEnabled = Boolean(businessDataId && userId);
  // Estado desconhecido (check pendente/falho) nao pode virar toggle:
  // isFavorite=false e so o default; setFavorite(!false) reafirmaria um
  // favorito existente e o usuario nunca conseguiria desfavoritar em outage.
  const favoriteUnknown = checkEnabled && (isCheckPending || favoriteError);

  const toggleFavorite = async (): Promise<boolean | null> => {
    if (!userId) {
      toast.error('Faca login para favoritar');
      return null;
    }
<<<<<<< ours
    if (favoriteUnknown) {
      toast.error('Nao foi possivel confirmar seu favorito. Tente novamente.');
      void refetchFavorite();
=======
    if (isFavorite === null || isPending) {
      toast.error(
        'Nao foi possivel confirmar o estado de favorito. Tente novamente.',
      );
      if (favoriteError) void refetchFavorite();
>>>>>>> theirs
      return null;
    }

    return toggleMutation();
  };

  return {
    isFavorite,
    favoriteError,
    retryFavorite: refetchFavorite,
    toggleFavorite,
<<<<<<< ours
    loading: isPending || favoriteUnknown,
    favoriteError,
    refetchFavorite,
=======
    loading: isPending || (enabled && favoriteLoading),
>>>>>>> theirs
  };
}

export function useCanonicalBusinessFavorites(businessDataIds: string[] = []) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const enabled = Boolean(userId && businessDataIds.length > 0);

  const {
    data,
    error: favoritesError,
    isLoading,
    isFetching,
    isPending: isCheckPending,
    isError: favoritesError,
    refetch,
  } = useQuery({
    queryKey: businessFavoriteKeys.ids(userId || '', businessDataIds),
    queryFn: async () => {
      if (!userId) return [];
      return BusinessFavoriteService.getFavoriteIdsForBusinesses(businessDataIds);
    },
    enabled,
    staleTime: 60 * 1000,
  });

  const favorites = data ?? [];
  // Sem leitura provada (loading/erro) ou fora da lista consultada, o estado
  // de uma empresa e desconhecido e o toggle nao grava as cegas.
  const favoritesStatus: 'known' | 'unknown' =
    !userId || data !== undefined ? 'known' : 'unknown';

  const { mutateAsync: toggleMutation, isPending } = useMutation({
    mutationFn: async (businessDataId: string) => {
      if (!userId) {
        throw new Error('Faca login para favoritar');
      }

      return setFavoriteConfirmed(
        businessDataId,
        !favorites.includes(businessDataId),
      );
    },
    onSuccess: (nextIsFavorite, businessDataId) => {
      if (!userId) return;

      queryClient.setQueryData<string[]>(
        businessFavoriteKeys.ids(userId, businessDataIds),
        (current = []) => {
          if (nextIsFavorite) {
            return current.includes(businessDataId)
              ? current
              : [...current, businessDataId];
          }

          return current.filter((id) => id !== businessDataId);
        },
      );
      queryClient.setQueryData(
        businessFavoriteKeys.status(userId, businessDataId),
        nextIsFavorite,
      );
      queryClient.invalidateQueries({ queryKey: businessFavoriteKeys.all });

      toast.success(
        nextIsFavorite
          ? 'Adicionado aos favoritos'
          : 'Removido dos favoritos',
      );
    },
    onError: (error) => {
      logger.error('[useCanonicalBusinessFavorites] Error toggling favorite', error);
      toast.error('Erro ao atualizar favorito');
    },
  });

  const isFavorite = (businessDataId: string | undefined): boolean | null => {
    if (!businessDataId) return null;
    if (!userId) return false;
    if (favoritesStatus !== 'known' || !businessDataIds.includes(businessDataId)) {
      return null;
    }
    return favorites.includes(businessDataId);
  };

  // Idem ao singular: lista desconhecida (pendente/falha) nao e "nenhum
  // favorito"; alternar a partir dela reafirma em vez de desfavoritar.
  const favoritesUnknown =
    Boolean(userId && businessDataIds.length > 0) &&
    (isCheckPending || favoritesError);

  const toggleFavorite = async (businessDataId: string) => {
    if (!userId) {
      toast.error('Faca login para favoritar');
      return null;
    }
<<<<<<< ours
    if (favoritesUnknown) {
      toast.error('Nao foi possivel confirmar seus favoritos. Tente novamente.');
      void refetch();
=======
    if (isFavorite(businessDataId) === null || isPending) {
      toast.error(
        'Nao foi possivel confirmar o estado de favorito. Tente novamente.',
      );
      if (favoritesError) void refetch();
>>>>>>> theirs
      return null;
    }

    return toggleMutation(businessDataId);
  };

  return {
    favorites,
<<<<<<< ours
    loading: isLoading || isFetching || isPending || favoritesUnknown,
=======
    favoritesStatus,
    favoritesError,
    retryFavorites: refetch,
    loading: isLoading || isFetching || isPending,
>>>>>>> theirs
    isFavorite,
    toggleFavorite,
    favoritesError,
    refetch,
  };
}
