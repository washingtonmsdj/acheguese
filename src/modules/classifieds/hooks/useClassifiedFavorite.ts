import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSessionContext } from "@/core/session";
import { ClassifiedFavoriteService } from "@/core/classifieds/services/ClassifiedFavoriteService";

/**
 * Estado do favorito do anúncio.
 *
 * `isFavorite === null` é DESCONHECIDO (sem perfil, carregando ou erro de
 * leitura) — nunca "não é favorito". O toggle só age sobre estado
 * conhecido e sem erro de refetch: assumir `false` no desconhecido
 * salvava de novo um anúncio já salvo (upsert idempotente = sucesso
 * falso) e nunca oferecia remover.
 */
export function useClassifiedFavorite(classifiedId: string | null | undefined) {
  const { activeProfile } = useSessionContext();
  const queryClient = useQueryClient();
  const profileId = activeProfile?.id ?? null;
  const queryKey = ["classified-favorite", profileId, classifiedId];

  const favoriteQuery = useQuery({
    queryKey,
    enabled: Boolean(profileId && classifiedId),
    queryFn: () => ClassifiedFavoriteService.isFavorite(classifiedId!),
  });

  const toggleMutation = useMutation({
    mutationFn: async () => {
      if (!classifiedId || !profileId) {
        throw new Error("Entre na sua conta para salvar favoritos.");
      }

      if (favoriteQuery.data === undefined || favoriteQuery.isError) {
        throw new Error(
          "Não foi possível confirmar se o anúncio já está nos favoritos. Tente novamente.",
        );
      }

      if (favoriteQuery.data) {
        await ClassifiedFavoriteService.removeFavorite(classifiedId);
        return false;
      }

      await ClassifiedFavoriteService.addFavorite(classifiedId);
      return true;
    },
    onSuccess: (nextValue) => {
      queryClient.setQueryData(queryKey, nextValue);
      void queryClient.invalidateQueries({ queryKey: ["classified-favorite", profileId] });
      void queryClient.invalidateQueries({ queryKey: ["classified-favorites", profileId] });
    },
  });

  return {
    canFavorite: Boolean(profileId),
    isFavorite: favoriteQuery.data ?? null,
    isLoading: favoriteQuery.isLoading,
    isError: favoriteQuery.isError,
    refetchFavorite: favoriteQuery.refetch,
    isPending: toggleMutation.isPending,
    toggleFavorite: toggleMutation.mutateAsync,
  };
}
