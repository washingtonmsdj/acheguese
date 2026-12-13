/**
 * Rating inválido (NaN, infinito, negativo, acima de 5, ausente) nunca
 * entra na ordenação "Melhor avaliados": `rating ?? 0` deixava NaN passar
 * e o comparador `right - left` com NaN devolvia ordem instável.
 * Inválido vira 0 = "Sem avaliações", nunca reputação inventada.
 */
export function normalizeNearbyRating(
  rating: number | null | undefined,
): number {
  return typeof rating === "number" &&
    Number.isFinite(rating) &&
    rating > 0 &&
    rating <= 5
    ? rating
    : 0;
}

/** Maior rating primeiro; inválido/ausente vai para o fim. */
export function compareNearbyRating(
  left: number | null | undefined,
  right: number | null | undefined,
): number {
  return normalizeNearbyRating(right) - normalizeNearbyRating(left);
}
