import { normalizeDriverRating } from "@/core/mobility/services/driverRating";

/**
 * Média de reputação dos motoristas (admin mobilidade).
 *
 * Só entra na média quem tem avaliação comprovada: `normalizeDriverRating`
 * (SSOT da leitura de rating) devolve 0 para ausência/inválido/fora de
 * [0, 5], e 0 é a convenção de "sem avaliação" — não uma nota zero.
 * Contar sem-avaliação no denominador (padrão anterior de
 * `getRealtimeMetrics`: `getNumeric(rating, 0) / total`) rebaixava a média
 * afirmada e, sem nenhum avaliado, afirmava 0 como se fosse reputação.
 * Sem amostra avaliada o resultado é `null` (sem avaliação), nunca 0.
 */
export function getAverageDriverRating(
  rows: readonly { rating: unknown }[],
): number | null {
  const rated = rows
    .map((row) => normalizeDriverRating(row.rating))
    .filter((rating) => rating > 0);

  if (rated.length === 0) return null;

  return rated.reduce((sum, rating) => sum + rating, 0) / rated.length;
}
