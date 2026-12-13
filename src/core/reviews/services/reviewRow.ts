import type { Tables } from "@/integrations/supabase";
import type { Review, ReviewProfileRef, ReviewType } from "../types";

export type ReviewRow = Tables<"reviews">;
export type ProfileRow = Pick<
  Tables<"profiles">,
  "id" | "name" | "avatar_url"
>;

/**
 * Nota e comentario da avaliacao (onda 29): a nota tem o contrato
 * gravado na coluna — `rating INTEGER NOT NULL CHECK (rating
 * BETWEEN 1 AND 5)` desde a criacao da tabela (20260412000000) — e
 * a RPC vigente (private.upsert_professional_profile_review,
 * 20260718181000) repete a faixa com erro codificado 22023
 * ('review_rating_out_of_range') e limita o comentario a 1000
 * caracteres apos o trim ('review_comment_too_long'), tratando
 * branco como ausencia (NULLIF(trim(COALESCE(p_comment, '')), '')).
 * O servico mandava os dois crus: nota 0/6/fracionaria/NaN/ausente
 * e comentario gigante so morriam no banco, com o erro codificado
 * em ingles ou o erro cru de constraint (23514/23502) vazando pro
 * autor — nunca a mensagem em PT do portao. Ausencia de comentario
 * e legitima (a coluna e nullable e a RPC a converte em NULL).
 * Nenhum numero novo: 1/5 sao a CHECK da propria tabela e 1000 e
 * o teto da RPC vigente.
 */
export const REVIEW_RATING_MIN = 1;
export const REVIEW_RATING_MAX = 5;
export const REVIEW_COMMENT_MAX_LENGTH = 1000;

export function assertValidReviewRating(value: unknown): void {
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new Error("A nota da avaliacao e invalida.");
  }
  if (
    !Number.isInteger(value) ||
    value < REVIEW_RATING_MIN ||
    value > REVIEW_RATING_MAX
  ) {
    throw new Error(
      `A nota da avaliacao precisa ser um numero inteiro entre ${REVIEW_RATING_MIN} e ${REVIEW_RATING_MAX}.`,
    );
  }
}

export function assertValidReviewComment(
  value: string | null | undefined,
): void {
  if (value === undefined || value === null) return;
  if (typeof value !== "string") {
    throw new Error("O comentario da avaliacao e invalido.");
  }
  if (value.trim().length > REVIEW_COMMENT_MAX_LENGTH) {
    throw new Error(
      `O comentario da avaliacao precisa ter no maximo ${REVIEW_COMMENT_MAX_LENGTH} caracteres.`,
    );
  }
}

export function sanitizeReviewComment(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, REVIEW_COMMENT_MAX_LENGTH);
}

export function normalizeReviewProfile(
  profile: ProfileRow | null,
): ReviewProfileRef | null {
  if (!profile) return null;
  return {
    id: profile.id,
    name: profile.name,
    avatar_url: profile.avatar_url,
  };
}

export function normalizeReviewRow(row: ReviewRow): Review {
  return {
    id: row.id,
    reviewed_profile_id: row.reviewed_profile_id,
    reviewer_profile_id: row.reviewer_profile_id,
    rating: row.rating,
    comment: sanitizeReviewComment(row.comment),
    review_type: row.review_type as ReviewType,
    status: row.status,
    photos: row.photos ?? [],
    business_response: row.business_response,
    business_response_at: row.business_response_at,
    order_id: row.order_id,
    helpful_count: row.helpful_count,
    not_helpful_count: row.not_helpful_count,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
