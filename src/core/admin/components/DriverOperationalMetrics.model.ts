export interface DriverOperationalMetricRow {
  id: string;
  name: string;
  avatar_url?: string;
  // null = desconhecido (nunca zero inventado); UI mostra "—".
  total_rides: number | null;
  rating: number | null;
  is_online: boolean;
}

export type DriverOperationalMetricsModel =
  | { status: "empty" }
  | { status: "invalid"; reason: string }
  | {
      status: "ready";
      registered: number;
      online: number;
      /** null = alguma linha com contador desconhecido (soma nao afirmavel). */
      totalRides: number | null;
      /** null = nenhum motorista com avaliacao registrada (sem denominador). */
      averageRating: number | null;
      topRated: DriverOperationalMetricRow[];
    };

const RATING_SCALE = 5;
const TOP_RATED_MIN_RIDES = 5;
const TOP_RATED_LIMIT = 5;

/**
 * Leitura operacional honesta: valor impossivel nao vira medicao nem e
 * clampado em silencio (negativo/fracao/NaN de corridas, nota fora de
 * 0..5, motorista duplicado). Nota 0 e a convencao de "sem avaliacao"
 * do read model e fica fora da media; sem denominador a media e null.
 */
export function buildDriverOperationalMetrics(
  drivers: readonly DriverOperationalMetricRow[],
): DriverOperationalMetricsModel {
  if (!Array.isArray(drivers)) {
    return { status: "invalid", reason: "Leitura de motoristas ausente." };
  }
  if (drivers.length === 0) return { status: "empty" };

  const seen = new Set<string>();
  for (const driver of drivers) {
    if (!driver || typeof driver.id !== "string" || driver.id.trim() === "") {
      return { status: "invalid", reason: "Motorista sem identificador na leitura." };
    }
    if (seen.has(driver.id)) {
      return {
        status: "invalid",
        reason: "Motorista duplicado na leitura operacional.",
      };
    }
    seen.add(driver.id);
    if (
      driver.total_rides !== null &&
      (!Number.isInteger(driver.total_rides) || driver.total_rides < 0)
    ) {
      return {
        status: "invalid",
        reason: "Contador de corridas impossivel na leitura operacional.",
      };
    }
    if (
      driver.rating !== null &&
      (!Number.isFinite(driver.rating) ||
        driver.rating < 0 ||
        driver.rating > RATING_SCALE)
    ) {
      return {
        status: "invalid",
        reason: "Avaliacao fora da escala 0 a 5 na leitura operacional.",
      };
    }
    if (typeof driver.is_online !== "boolean") {
      return {
        status: "invalid",
        reason: "Presenca online sem valor booleano na leitura operacional.",
      };
    }
  }

  const rated = drivers.filter(
    (driver): driver is DriverOperationalMetricRow & { rating: number } =>
      driver.rating !== null && driver.rating > 0,
  );
  return {
    status: "ready",
    registered: drivers.length,
    online: drivers.filter((driver) => driver.is_online).length,
    totalRides: drivers.some((driver) => driver.total_rides === null)
      ? null
      : drivers.reduce((sum, driver) => sum + (driver.total_rides ?? 0), 0),
    averageRating:
      rated.length === 0
        ? null
        : rated.reduce((sum, driver) => sum + driver.rating, 0) / rated.length,
    topRated: drivers
      .flatMap((driver) =>
        driver.total_rides !== null &&
        driver.total_rides >= TOP_RATED_MIN_RIDES &&
        driver.rating !== null &&
        driver.rating > 0
          ? [{ ...driver, total_rides: driver.total_rides, rating: driver.rating }]
          : [],
      )
      .sort((a, b) => b.rating - a.rating || b.total_rides - a.total_rides)
      .slice(0, TOP_RATED_LIMIT),
  };
}
