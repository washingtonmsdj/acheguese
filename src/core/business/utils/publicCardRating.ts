import { normalizeNearbyRating } from "@/core/nearby/utils/nearbyRating";

/**
 * Display de avaliação dos cards públicos de listagem (categoria).
 *
 * Nota só existe com par provado: contagem inteira > 0 e média finita em
 * (0, 5] (SSOT `normalizeNearbyRating`). Sem isso, o card afirmava
 * "0.0 (0)" para empresa nova — nota zero inventada — e exibia
 * NaN/fora da escala crus quando o dado vinha inválido.
 */

export type PublicCardRatingDisplay = {
  kind: "rated" | "count-only" | "none" | "unavailable";
  label: string;
  filledStars: number;
};

/** Contagem de avaliações provada: inteiro finito >= 0; resto é desconhecido. */
export function provenReviewCount(
  totalReviews: number | null | undefined,
): number | null {
  return typeof totalReviews === "number" &&
    Number.isFinite(totalReviews) &&
    Number.isInteger(totalReviews) &&
    totalReviews >= 0
    ? totalReviews
    : null;
}

function reviewCountLabel(count: number): string {
  return `${count} ${count === 1 ? "avaliação" : "avaliações"}`;
}

export function resolvePublicCardRating(
  rating: number | null | undefined,
  totalReviews: number | null | undefined,
): PublicCardRatingDisplay {
  const count = provenReviewCount(totalReviews);
  if (count === null) {
    return { kind: "unavailable", label: "Avaliações indisponíveis", filledStars: 0 };
  }
  if (count === 0) {
    return { kind: "none", label: "Sem avaliações", filledStars: 0 };
  }

  const provenRating = normalizeNearbyRating(rating);
  if (provenRating <= 0) {
    return { kind: "count-only", label: reviewCountLabel(count), filledStars: 0 };
  }

  return {
    kind: "rated",
    label: `${provenRating.toFixed(1)} (${reviewCountLabel(count)})`,
    filledStars: Math.floor(provenRating),
  };
}
