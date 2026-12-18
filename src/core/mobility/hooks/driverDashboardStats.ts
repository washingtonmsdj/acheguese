/**
 * Estatisticas do header Motorista/Motoboy (fail-closed).
 *
 * `rating`/`acceptance_rate` chegam anulaveis da barreira de identidade
 * (`driverDataRecord`): campo sujo/fora do CHECK vira null = desconhecido.
 * O dashboard convertia esse desconhecido em reputacao perfeita inventada
 * (`rating ?? 5.0`, `acceptance_rate ?? 100`) e horas online em 0 fixo.
 * Desconhecido continua null aqui; a apresentacao mostra "—", nunca fato.
 * Valor provado (inclusive 0) e preservado.
 */
export interface DriverDashboardStatsInput {
  rating?: unknown;
  acceptance_rate?: unknown;
  total_rides?: unknown;
  total_rides_completed?: unknown;
  total_rides_cancelled?: unknown;
}

export interface DriverDashboardStats {
  avgRating: number | null;
  totalRides: number;
  acceptanceRate: number | null;
  completedRides: number;
  cancelledRides: number;
  onlineHoursToday: number | null;
}

function provenInRange(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
    ? value
    : null;
}

function provenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

export function resolveDriverDashboardStats(
  driverData: DriverDashboardStatsInput | null | undefined,
  counts: {
    completedCount: number;
    payableCompletedCount: number;
    cancelledCount: number;
  },
): DriverDashboardStats {
  return {
    avgRating: provenInRange(driverData?.rating, 0, 5),
    totalRides: provenCount(driverData?.total_rides) ?? counts.completedCount,
    acceptanceRate: provenInRange(driverData?.acceptance_rate, 0, 100),
    completedRides:
      provenCount(driverData?.total_rides_completed) ??
      counts.payableCompletedCount,
    cancelledRides:
      provenCount(driverData?.total_rides_cancelled) ?? counts.cancelledCount,
    // Sem fonte de horas online neste dashboard: desconhecido, nao 0.
    onlineHoursToday: null,
  };
}
