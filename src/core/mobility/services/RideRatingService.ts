import { supabase } from "@/integrations/supabase";
import {
  assertValidRideRating,
  assertValidRideRatingRideId,
  assertValidRideSubRating,
  resolveRideRatingCommandResult,
  resolveRideRatingSummary,
  sanitizeRideRatingComment,
  type RideRatingCommandResult,
  type RideRatingSummary,
} from "./rideRating";

export type { RideRatingCommandResult, RideRatingSummary };

export interface CreateRideRatingInput {
  rideId: string;
  rating: number;
  comment?: string | null;
  behaviorRating?: number | null;
  punctualityRating?: number | null;
  paymentRating?: number | null;
}

function assertProvenId(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "" || value !== value.trim()) {
    throw new Error(`Identificador de ${label} invalido.`);
  }
  return value;
}

export class RideRatingService {
  static async upsert(
    input: CreateRideRatingInput,
  ): Promise<RideRatingCommandResult> {
    // Portão de escrita (onda 44): nota/sub-notas/comentário julgados pelo
    // juiz único `rideRating.ts` antes da RPC — valor sem prova não viaja
    // pro banco pra morrer no erro codificado 22023 em inglês. Onda 46:
    // id da corrida idem, e a resposta só nasce pela barreira do juiz.
    const { data, error } = await supabase.rpc("submit_ride_rating", {
      p_ride_id: assertValidRideRatingRideId(input.rideId),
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
    return resolveRideRatingCommandResult(data);
  }

  static async getSummary(profileId: string): Promise<RideRatingSummary> {
    const provenProfileId = assertProvenId(profileId, "perfil");
    const { data, error } = await supabase.rpc("get_ride_rating_summary", {
      p_profile_id: provenProfileId,
    });
    if (error) throw error;
    // Barreira onda46: identidade ecoada, contagem sem coerção e par
    // média/contagem coerente — ver rideRating.ts.
    return resolveRideRatingSummary(data, profileId);
  }
}
