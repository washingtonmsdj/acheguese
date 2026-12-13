import { supabase } from "@/integrations/supabase";
import { normalizeDriverRating } from "./driverRating";
import {
  assertValidRideRating,
  assertValidRideSubRating,
  sanitizeRideRatingComment,
} from "./rideRating";

export interface CreateRideRatingInput {
  rideId: string;
  rating: number;
  comment?: string | null;
  behaviorRating?: number | null;
  punctualityRating?: number | null;
  paymentRating?: number | null;
}

export interface RideRatingCommandResult {
  ratingId: string;
  trustEventId: string;
}

export interface RideRatingSummary {
  profileId: string;
  averageRating: number;
  totalRatings: number;
}

function asCommandResult(value: unknown): RideRatingCommandResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Resposta invalida do comando de avaliacao.");
  }

  const result = value as Record<string, unknown>;
  if (
    typeof result.ratingId !== "string" ||
    typeof result.trustEventId !== "string"
  ) {
    throw new Error("Resposta incompleta do comando de avaliacao.");
  }
  return {
    ratingId: result.ratingId,
    trustEventId: result.trustEventId,
  };
}

export class RideRatingService {
  static async upsert(
    input: CreateRideRatingInput,
  ): Promise<RideRatingCommandResult> {
    // Portão de escrita (onda 44): nota/sub-notas/comentário julgados pelo
    // juiz único `rideRating.ts` antes da RPC — valor sem prova não viaja
    // pro banco pra morrer no erro codificado 22023 em inglês.
    const { data, error } = await supabase.rpc("submit_ride_rating", {
      p_ride_id: input.rideId,
      p_rating: assertValidRideRating(input.rating),
      p_comment: sanitizeRideRatingComment(input.comment),
      p_behavior_rating: assertValidRideSubRating(
        input.behaviorRating,
        "comportamento",
      ),
      p_punctuality_rating: assertValidRideSubRating(
        input.punctualityRating,
        "pontualidade",
      ),
      p_payment_rating: assertValidRideSubRating(
        input.paymentRating,
        "pagamento",
      ),
    });

    if (error) throw error;
    return asCommandResult(data);
  }

  static async getSummary(profileId: string): Promise<RideRatingSummary> {
    const { data, error } = await supabase.rpc("get_ride_rating_summary", {
      p_profile_id: profileId,
    });
    if (error) throw error;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Resumo de avaliacoes indisponivel.");
    }

    const summary = data as Record<string, unknown>;
    return {
      profileId:
        typeof summary.profile_id === "string" ? summary.profile_id : profileId,
      // Fail-closed (mesmo contrato do perfil do motorista): média fora
      // de 0–5 não é reputação; contagem fracionada/negativa não é contagem.
      averageRating: normalizeDriverRating(summary.average_rating),
      totalRatings: (() => {
        const total = Number(summary.total_ratings);
        return Number.isInteger(total) && total >= 0 ? total : 0;
      })(),
    };
  }
}
