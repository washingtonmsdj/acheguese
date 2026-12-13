/**
 * Ride coordinate pair read normalization (fail-closed).
 *
 * Dispatch/tracking reads trusted whatever the row carried as long as it
 * was non-null (or merely finite): a latitude of 999, a NaN longitude or a
 * half-pair (lat without lng) flowed into pre-accept offers as a real
 * coarse location and into haversine estimates as a real distance. A pair
 * is only a location when BOTH components are finite numbers inside the
 * globe (|lat| <= 90, |lng| <= 180); anything else is "no location" =
 * both null. Never invented, never half a pair, never 0,0.
 */
export function normalizeCoordinatePair(
  lat: number | null | undefined,
  lng: number | null | undefined,
): { lat: number | null; lng: number | null } {
  const valid =
    typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    typeof lng === "number" && Number.isFinite(lng) && Math.abs(lng) <= 180;
  return valid ? { lat, lng } : { lat: null, lng: null };
}
