/**
 * Modelo de exibição das estatísticas do motorista (fail-closed).
 *
 * Antes o card convertia tudo com `Number(campo ?? 0)`: nota ausente virava
 * "0.0" (reputação péssima inventada), total zero virava "0% de conclusão"
 * com veredito "pode melhorar", contagem de avaliações desconhecida virava
 * "ainda sem avaliações" e NaN/negativo/fracionário eram exibidos como fato.
 *
 * Regra: cada campo só é fato quando provado no contrato; o resto é `null`
 * (desconhecido, exibido como "—"). Zero provado continua zero. A taxa de
 * conclusão só existe com total > 0 e concluídas <= total; nota só existe
 * em (0, 5] — 0 é a convenção das leituras para "sem nota", não uma nota.
 */

export interface DriverStatsCardModel {
  completedRides: number | null;
  cancelledRides: number | null;
  totalRides: number | null;
  completionRate: number | null;
  cancellationRate: number | null;
  rating: number | null;
  totalRatings: number | null;
}

function provenCount(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
    ? value + 0
    : null;
}

function provenRate(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100
    ? value + 0
    : null;
}

function provenRating(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 5
    ? value
    : null;
}

export function resolveDriverStatsCardModel(
  driverData: unknown,
  reviewCount: unknown,
): DriverStatsCardModel {
  const row: Record<string, unknown> =
    driverData !== null &&
    typeof driverData === "object" &&
    !Array.isArray(driverData)
      ? (driverData as Record<string, unknown>)
      : {};

  const totalRides = provenCount(row.total_rides);
  const completedRides = provenCount(row.total_rides_completed);
  const cancelledRides = provenCount(row.total_rides_cancelled);

  const completionRate =
    totalRides !== null &&
    totalRides > 0 &&
    completedRides !== null &&
    completedRides <= totalRides
      ? (completedRides / totalRides) * 100
      : null;

  return {
    completedRides,
    cancelledRides,
    totalRides,
    completionRate,
    cancellationRate: provenRate(row.cancellation_rate),
    rating: provenRating(row.rating),
    totalRatings: provenCount(reviewCount),
  };
}
