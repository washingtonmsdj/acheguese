/**
 * Ride price read normalization (fail-closed).
 *
 * Fares are server-owned (quote/dispatch in Postgres), but the reads
 * trusted whatever the row carried: `suggested_price ?? undefined` and
 * `nullableNumber` (finite-only) let a negative or NaN fare through as a
 * real quote — a negative price shown to the driver/passenger, or summed
 * into driver earnings. A value is only a price when it is finite and
 * >= 0; anything else is "no price" = null. Never invented, never
 * clamped from a negative into a positive fare.
 */
export function normalizeRidePrice(value: unknown): number | null {
  const parsed =
    typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) return null;
  return parsed >= 0 ? parsed : null;
}
