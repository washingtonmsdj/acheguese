/**
 * Driver ride-count read normalization (fail-closed, onda22).
 *
 * `DriverService` exposed `total_rides ?? 0` raw: a negative, fractional
 * or NaN counter from the row/view became the driver's public ride
 * count. A value is only a count when it is a finite integer >= 0;
 * anything else is "no proven rides" = 0 — never a fabricated count and
 * never a fractional/negative one.
 */
export function normalizeRideCount(value: unknown): number {
  const parsed =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) return 0;
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}
