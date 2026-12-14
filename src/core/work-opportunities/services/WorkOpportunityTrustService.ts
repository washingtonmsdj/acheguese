import {
  OperationalTrustCommandService,
  type WorkOpportunityFeedbackAnswer,
} from "@/core/trust";
import { supabase } from "@/integrations/supabase";

export type OpportunityFeedbackAnswer = WorkOpportunityFeedbackAnswer;

export interface SubmitOpportunityFeedbackInput {
  answer: OpportunityFeedbackAnswer;
  opportunityId: string;
  comment?: string;
}

export interface ProfessionalReputationSnapshot {
  professional_id: string;
  total_feedback: number;
  avg_rating: number;
  positive_feedback: number;
  neutral_feedback: number;
  negative_feedback: number;
}

function countField(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
    ? value
    : null;
}

/**
 * A RPC devolve JSONB: o cast antigo aceitava avg_rating texto/fora da
 * faixa (quebrava .toFixed na tela) e contagem negativa/fracionaria como
 * reputacao provada. Construcao explicita, conferindo o profissional
 * pedido; forma divergente e indisponibilidade declarada, nao numero fingido.
 */
function asReputation(
  value: unknown,
  professionalId: string,
): ProfessionalReputationSnapshot {
  const unavailable = () => new Error("Reputacao profissional indisponivel.");
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw unavailable();
  }
  const record = value as Record<string, unknown>;
  const total = countField(record.total_feedback);
  const positive = countField(record.positive_feedback);
  const neutral = countField(record.neutral_feedback);
  const negative = countField(record.negative_feedback);
  const avg = record.avg_rating;
  if (
    record.professional_id !== professionalId ||
    total === null ||
    positive === null ||
    neutral === null ||
    negative === null ||
    typeof avg !== "number" ||
    !Number.isFinite(avg) ||
    avg < 0 ||
    avg > 5
  ) {
    throw unavailable();
  }
  return {
    professional_id: professionalId,
    total_feedback: total,
    avg_rating: avg,
    positive_feedback: positive,
    neutral_feedback: neutral,
    negative_feedback: negative,
  };
}

class WorkOpportunityTrustServiceClass {
  async submitFeedback(input: SubmitOpportunityFeedbackInput): Promise<void> {
    await OperationalTrustCommandService.submitWorkOpportunityFeedback({
      opportunityId: input.opportunityId,
      answer: input.answer,
      description: input.comment,
    });
  }

  async getProfessionalReputation(
    professionalId: string,
  ): Promise<ProfessionalReputationSnapshot> {
    const { data, error } = await supabase.rpc(
      "get_professional_trust_reputation",
      { p_professional_id: professionalId },
    );

    if (error) throw error;
    return asReputation(data, professionalId);
  }
}

export const workOpportunityTrustService =
  new WorkOpportunityTrustServiceClass();
export { workOpportunityTrustService as WorkOpportunityTrustService };
