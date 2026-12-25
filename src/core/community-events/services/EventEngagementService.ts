import { supabase } from "@/integrations/supabase";
import { ProfileSavedEntityService } from "@/core/engagement/services/ProfileSavedEntityService";
import { EVENT_REVIEW_STATUS } from "@/core/community-events/config/eventOperationalPolicy";
import { eventMutationService } from "@/core/community-events/services/EventMutationService";
import { logger } from "@/shared/utils/logger";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import { toValidDateString } from "@/core/community-events/mappers";

export const EVENT_REVIEW_LIMITS = {
  minRating: 1,
  maxRating: 5,
  minCommentLength: 10,
  maxCommentLength: 600,
} as const;


export interface EventReview {
  id: string;
  eventId: string;
  reviewerProfileId: string;
  userName: string;
  userAvatar?: string | null;
  rating: number;
  comment: string;
  date: string;
  helpful: number;
  verified: boolean;
}

export interface SubmitEventReviewInput {
  eventId: string;
  reviewerProfileId: string;
  rating: number;
  comment: string;
}

type EventReviewRow = {
  id: string;
  event_id: string;
  reviewer_profile_id: string;
  rating: number;
  comment: string;
  helpful_count: number | null;
  created_at: string;
  status?: string | null;
  profiles?:
    | {
        display_name?: string | null;
        name?: string | null;
        avatar_url?: string | null;
        verified?: boolean | null;
      }
    | Array<{
        display_name?: string | null;
        name?: string | null;
        avatar_url?: string | null;
        verified?: boolean | null;
      }>
    | null;
};

const EVENT_REVIEW_SELECT = [
  "id",
  "event_id",
  "reviewer_profile_id",
  "rating",
  "comment",
  "helpful_count",
  "created_at",
  "status",
  "profiles(display_name,name,avatar_url,verified)",
].join(",");

function normalizeReviewComment(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function validateEventReviewInput(input: Pick<SubmitEventReviewInput, "rating" | "comment">):
  | { valid: true; comment: string }
  | { valid: false; message: string } {
  if (!Number.isInteger(input.rating) || input.rating < EVENT_REVIEW_LIMITS.minRating || input.rating > EVENT_REVIEW_LIMITS.maxRating) {
    return { valid: false, message: "Selecione uma nota valida." };
  }

  const comment = normalizeReviewComment(input.comment);
  if (comment.length < EVENT_REVIEW_LIMITS.minCommentLength) {
    return { valid: false, message: `O comentario deve ter pelo menos ${EVENT_REVIEW_LIMITS.minCommentLength} caracteres.` };
  }
  if (comment.length > EVENT_REVIEW_LIMITS.maxCommentLength) {
    return { valid: false, message: `O comentario deve ter no maximo ${EVENT_REVIEW_LIMITS.maxCommentLength} caracteres.` };
  }

  return { valid: true, comment };
}

/**
 * Review fail-closed: status presente e diferente de ativo (oculta/removida/
 * desconhecida) não entra na lista pública — devolve null.
 */
export function mapEventReview(row: EventReviewRow): EventReview | null {
  if (row.status != null && row.status.trim().toLowerCase() !== EVENT_REVIEW_STATUS.active) {
    return null;
  }
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  const rating = typeof row.rating === "number" && Number.isFinite(row.rating)
    ? Math.min(EVENT_REVIEW_LIMITS.maxRating, Math.max(EVENT_REVIEW_LIMITS.minRating, Math.round(row.rating)))
    : EVENT_REVIEW_LIMITS.minRating;
  const helpful = typeof row.helpful_count === "number" && Number.isFinite(row.helpful_count)
    ? Math.max(0, Math.floor(row.helpful_count))
    : 0;
  const name = profile?.display_name?.trim() || profile?.name?.trim() || "Participante";
  return {
    id: row.id,
    eventId: row.event_id,
    reviewerProfileId: row.reviewer_profile_id,
    userName: name,
    userAvatar: profile?.avatar_url?.trim() || null,
    rating,
    comment: typeof row.comment === "string" ? row.comment.trim() : "",
    date: toValidDateString(row.created_at) ?? "",
    helpful,
    verified: profile?.verified === true,
  };
}

export class EventEngagementService {
  /**
   * SSOT erro != sem avaliacoes (onda 291B, residuo 290B): falha de
   * leitura propaga — nunca []. []/0 so quando a consulta responde
   * vazia; senao o consumidor exibe "0.0 / nenhuma avaliacao" como
   * sucesso falso e esconde avaliacoes existentes.
   */
  static async getReviews(eventId: string): Promise<EventReview[]> {
    try {
      const { data, error } = await supabase
        .from("event_reviews" as never)
        .select(EVENT_REVIEW_SELECT)
        .eq("event_id", eventId)
        .eq("status", EVENT_REVIEW_STATUS.active)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return ((data ?? []) as unknown as EventReviewRow[])
        .map(mapEventReview)
        .filter((review): review is EventReview => review !== null);
    } catch (error) {
      // Erro != nenhuma avaliacao (onda 283B).
      logger.error("EventEngagementService.getReviews", error);
      throw new Error("Nao foi possivel carregar as avaliacoes deste evento.");
    }
  }

  static async submitReview(input: SubmitEventReviewInput): Promise<EventReview> {
    const validation = validateEventReviewInput(input);
    if (validation.valid === false) throw new Error(validation.message);

    const { data, error } = await supabase
      .from("event_reviews" as never)
      .upsert({
        event_id: input.eventId,
        reviewer_profile_id: input.reviewerProfileId,
        rating: input.rating,
        comment: validation.comment,
        status: EVENT_REVIEW_STATUS.active,
      } as never, { onConflict: "event_id,reviewer_profile_id" })
      .select(EVENT_REVIEW_SELECT)
      .single();

    if (error) {
      logger.error("EventEngagementService.submitReview", error);
      throw new Error("Nao foi possivel publicar a avaliacao.");
    }

    const review = mapEventReview(data as unknown as EventReviewRow);
    if (!review) throw new Error("Nao foi possivel publicar a avaliacao.");
    return review;
  }

  static async markReviewHelpful(reviewId: string, profileId: string): Promise<void> {
    await eventMutationService.markReviewHelpful(reviewId, profileId);
  }

  static async getFavoriteEventIds(): Promise<string[]> {
    return ProfileSavedEntityService.getSavedEntityIds("event");
  }

  static async addFavorite(eventId: string): Promise<void> {
    return ProfileSavedEntityService.save("event", eventId);
  }

  static async removeFavorite(eventId: string): Promise<void> {
    return ProfileSavedEntityService.remove("event", eventId);
  }

  static async clearFavorites(): Promise<void> {
    return ProfileSavedEntityService.clearProfileSavedEntities("event");
  }
}
