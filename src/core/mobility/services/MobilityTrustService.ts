import {
  OperationalTrustCommandService,
  type OperationalTrustFeedbackInput,
  type RideTrustFeedbackSubjectRole,
} from "@/core/trust";

/**
 * Alvo do feedback de confianca da corrida (fail-closed, onda 317B).
 *
 * O contrato vigente da RPC `submit_ride_trust_feedback` e o papel
 * semantico do avaliado, nao o UUID do perfil (argumento aposentado).
 * O formulario generico entrega o `id` do alvo em `subjectProfileId`;
 * quem oferece alvo de corrida tem de oferecer o papel
 * (customer/merchant/driver/courier). Antes, qualquer outro valor —
 * inclusive o UUID do motorista vindo do historico do passageiro —
 * era rebaixado em silencio para "counterparty": o feedback nascia
 * atribuido a um papel que ninguem escolheu, sem erro visivel.
 * Seletor nao provado agora lanca e nada e enviado.
 */
const EXPLICIT_RIDE_FEEDBACK_ROLES = new Set<RideTrustFeedbackSubjectRole>([
  "customer",
  "merchant",
  "driver",
  "courier",
]);

export class MobilityTrustService {
  static submitFeedback(
    rideId: string,
    input: OperationalTrustFeedbackInput,
  ) {
    if (typeof rideId !== "string" || rideId.trim() === "") {
      throw new Error("Corrida sem identidade para registrar o feedback.");
    }

    const selector = input.subjectProfileId as RideTrustFeedbackSubjectRole;
    if (!EXPLICIT_RIDE_FEEDBACK_ROLES.has(selector)) {
      throw new Error(
        "Participante avaliado nao identificado: informe o papel " +
          "(cliente, loja, motorista ou motoboy) da corrida.",
      );
    }

    return OperationalTrustCommandService.submitRideFeedback(rideId, {
      subjectRole: selector,
      rating: input.rating,
      reasonCode: input.reasonCode,
      description: input.description,
    });
  }
}