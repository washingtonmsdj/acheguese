/**
 * Driver ride-count read normalization (fail-closed, onda22).
 *
 * `DriverService` exposed `total_rides ?? 0` raw: a negative, fractional
 * or NaN counter from the row/view became the driver's public ride
 * count. A value is only a count when it is a finite integer >= 0;
 * anything else is "no proven rides" = 0 — never a fabricated count and
 * never a fractional/negative one.
 */
/**
 * Forma de exibicao: invalido vira null (ausencia declarada), nunca
 * "(0 corridas)" inventado; zero valido continua zero. Inteiro acima do
 * seguro nao e contagem provavel (o float nem representa o inteiro).
 * Juiz unico — normalize delega.
 */
export function parseRideCountOrNull(value: unknown): number | null {
  const parsed =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isSafeInteger(parsed)) return null;
  return parsed >= 0 ? parsed + 0 : null;
}

export function normalizeRideCount(value: unknown): number {
  return parseRideCountOrNull(value) ?? 0;
}
