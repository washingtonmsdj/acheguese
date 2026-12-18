/**
 * useCreateAlert - Criação de alerta com invalidação de cache
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { communityAlertService } from "../services/CommunityAlertService";
import type { CreateAlertPayload, AlertRpcError, AlertRpcResult } from "../domain/types";

const RPC_ERROR_MESSAGES: Record<AlertRpcError, string> = {
  not_authenticated: "Você precisa estar autenticado.",
  phone_not_verified: "Verifique seu telefone para criar alertas.",
  account_too_new: "Sua conta é muito recente para criar alertas.",
  profile_not_found: "Perfil não encontrado.",
  location_id_required: "Localização obrigatória para criar alertas.",
  location_not_found: "Localização informada não foi encontrada.",
  location_must_be_locality: "O alerta deve ser publicado em um bairro ou distrito.",
  location_must_be_district: "O alerta deve ser publicado em um bairro.",
  verified_residence_required:
    "Você precisa de uma residência verificada neste bairro para criar alertas.",
  rate_limit_exceeded: "Você atingiu o limite de 3 alertas em 24 horas.",
  invalid_category: "Categoria inválida.",
  invalid_title_length: "Título fora do tamanho permitido.",
  invalid_description_length: "Descrição fora do tamanho permitido.",
  blocked_content: "O conteúdo do alerta foi bloqueado pela moderação.",
  duplicate_alert: "Já existe um alerta recente desta categoria neste bairro.",
  internal_error: "Erro interno. Tente novamente.",
};

export function useCreateAlert() {
  const queryClient = useQueryClient();

  return useMutation<AlertRpcResult, Error, CreateAlertPayload>({
    mutationFn: (payload: CreateAlertPayload) => communityAlertService.createAlert(payload),
    onSuccess: (result) => {
      if (result.success) {
        queryClient.invalidateQueries({ queryKey: ["community-alerts"] });
      }
    },
  });
}

export { RPC_ERROR_MESSAGES };
