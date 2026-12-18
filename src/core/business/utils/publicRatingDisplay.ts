/**
 * SSOT de exibição da nota pública da empresa.
 *
 * Nota e contagem só valem como par provado da mesma fonte (snapshot):
 * contagem zero/ilegível ⇒ nenhuma nota exibida (nunca "0.0" inventado nem
 * rating stale de outra fonte); contagem provada sem nota válida ⇒ só a
 * contagem, sem nota fingida.
 */
export interface PublicRatingDisplay {
  /** Nota exibível (0 < nota ≤ 5) ou null quando não provada. */
  readonly rating: number | null;
  /** Contagem provada de avaliações (0 = nenhuma provada). */
  readonly reviewCount: number;
  readonly hasReviews: boolean;
}

function provenReviewCount(value: unknown): number {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
    ? value
    : 0;
}

function provenRating(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 5
    ? value
    : null;
}

export function resolvePublicRatingDisplay(
  rating: unknown,
  reviewCount: unknown,
): PublicRatingDisplay {
  const count = provenReviewCount(reviewCount);
  return {
    rating: count > 0 ? provenRating(rating) : null,
    reviewCount: count,
    hasReviews: count > 0,
  };
}

/** Nota de empresa relacionada (sem contagem): só exibe se provada. */
export function resolveRelatedRating(rating: unknown): number | null {
  return provenRating(rating);
}

export function formatReviewCountLabel(reviewCount: number): string {
  return reviewCount === 1 ? "1 avaliação" : `${reviewCount} avaliações`;
}
