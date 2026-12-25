/**
 * useGastronomySetup - Hook para criacao/edicao do perfil gastronomico
 *
 * Consome GastronomyProfileService (SSOT).
 * Nao acessa Supabase diretamente.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { BusinessCategory } from '@/core/business/types/Business';
import { GastronomyProfileService } from '@/core/business/services/GastronomyProfileService';
import { getBusinessCategoryByBusinessDataId } from '@/core/business/services/gastronomy-runtime.queries';
import type {
  CreateGastronomyProfileInput,
  UpdateGastronomyProfileInput,
} from '../types/gastronomy';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

export function useGastronomySetup(businessId: string) {
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    data: profile,
    isLoading,
    isSuccess: profileLoaded,
    error: fetchError,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: ['gastronomy-profile', businessId],
    queryFn: async () => {
      const result = await GastronomyProfileService.getByBusinessId(businessId);
      // Erro de leitura nao e "sem perfil": lancar para a query entrar em
      // estado de erro em vez de devolver data:null como se fosse vazio.
      if (result.error) {
        throw new Error(result.error);
      }
      return result.data;
    },
    enabled: !!businessId,
  });

  const { data: businessCategory } = useQuery({
    queryKey: ['business-category', businessId],
    queryFn: async () =>
      (await getBusinessCategoryByBusinessDataId(businessId)) as BusinessCategory | null,
    enabled: !!businessId,
  });

  // So e "novo" depois de uma leitura bem-sucedida sem perfil. Em erro ou
  // durante o carregamento o estado e desconhecido, nunca "novo".
  const isNew = profileLoaded && !profile;

  const createMutation = useMutation({
    mutationFn: (input: CreateGastronomyProfileInput) =>
      GastronomyProfileService.createProfileForBusiness(input),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['gastronomy-profile', businessId] });
      queryClient.invalidateQueries({ queryKey: ['gastronomy-status', businessId] });
      queryClient.invalidateQueries({ queryKey: ['gastronomy-menu-id', businessId] });

      if (result.error && result.data) {
        toast.warning(getFriendlyErrorMessage(result.error));
        return;
      }

      if (result.error) {
        toast.error(getFriendlyErrorMessage(result.error));
        return;
      }

      if (!result.data) {
        toast.error('Nao foi possivel confirmar a criacao do perfil gastronomico. Tente novamente.');
        return;
      }

      toast.success('Perfil gastronomico criado com sucesso!');
    },
    onError: (err: Error) => toast.error(getFriendlyErrorMessage(err, "Não foi possível concluir agora. Tente novamente.")),
  });

  const updateMutation = useMutation({
    mutationFn: (input: UpdateGastronomyProfileInput) =>
      GastronomyProfileService.updateProfile(businessId, input),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['gastronomy-profile', businessId] });
      queryClient.invalidateQueries({ queryKey: ['gastronomy-menu-id', businessId] });

      if (result.error && result.data) {
        toast.warning(getFriendlyErrorMessage(result.error));
        return;
      }

      if (result.error) {
        toast.error(getFriendlyErrorMessage(result.error));
        return;
      }

      if (!result.data) {
        toast.error('Nao foi possivel confirmar a atualizacao do perfil gastronomico. Tente novamente.');
        return;
      }

      toast.success('Perfil gastronomico atualizado!');
    },
    onError: (err: Error) => toast.error(getFriendlyErrorMessage(err, "Não foi possível concluir agora. Tente novamente.")),
  });

  const save = async (
    input: CreateGastronomyProfileInput | UpdateGastronomyProfileInput,
  ): Promise<boolean> => {
    // Sem leitura confirmada nao da para decidir criar vs atualizar:
    // gravar aqui poderia tentar criar por cima de um perfil existente.
    if (!profileLoaded || fetchError) {
      toast.error(
        'Nao foi possivel carregar o perfil gastronomico. Tente novamente antes de salvar.',
      );
      return false;
    }
    setIsSubmitting(true);
    try {
      const result = isNew
        ? await createMutation.mutateAsync(input as CreateGastronomyProfileInput)
        : await updateMutation.mutateAsync(input as UpdateGastronomyProfileInput);

      // Sucesso so com dado confirmado e sem erro: parcial
      // (perfil gravado, cardapio inicial nao preparado) precisa
      // manter o gestor no setup para salvar de novo, e resposta
      // vazia sem erro nao confirma nada.
      return Boolean(result.data) && !result.error;
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    profile,
    businessCategory,
    isLoading,
    isNew,
    isSubmitting,
    fetchError,
    refetchProfile,
    save,
  };
}
