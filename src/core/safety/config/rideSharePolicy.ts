export const SAFETY_RIDE_SHARE_POLICY = {
  defaultExpirationHours: 24,
  minExpirationHours: 1,
  maxExpirationHours: 168,
  refreshIntervalMs: 10_000,
  /**
   * A shared location is only presented as live while it is this fresh.
   * Older readings stay visible as the last known position, labelled with
   * their age — never as real-time tracking.
   */
  locationFreshMaxAgeMs: 90_000,
  /** Tolerated device/server clock skew before a timestamp is distrusted. */
  locationMaxClockSkewMs: 60_000,
} as const;

export type SharedRideLocationFreshness =
  | { state: "fresh"; ageMs: number }
  | { state: "stale"; ageMs: number }
  | { state: "unknown"; ageMs: null };

/**
 * Fail-closed freshness assessment for the public shared-ride location.
 * Missing, unparseable or implausibly future timestamps are "unknown",
 * never fresh.
 */
export function assessSharedRideLocationFreshness(
  timestamp: string | null | undefined,
  nowMs: number,
): SharedRideLocationFreshness {
  if (!timestamp) return { state: "unknown", ageMs: null };
  const capturedMs = Date.parse(timestamp);
  if (!Number.isFinite(capturedMs)) return { state: "unknown", ageMs: null };

  const ageMs = nowMs - capturedMs;
  if (ageMs < -SAFETY_RIDE_SHARE_POLICY.locationMaxClockSkewMs) {
    return { state: "unknown", ageMs: null };
  }

  const clampedAgeMs = Math.max(0, ageMs);
  return clampedAgeMs <= SAFETY_RIDE_SHARE_POLICY.locationFreshMaxAgeMs
    ? { state: "fresh", ageMs: clampedAgeMs }
    : { state: "stale", ageMs: clampedAgeMs };
}

export function formatSharedRideLocationAge(ageMs: number): string {
  if (ageMs < 60_000) return `há ${Math.max(1, Math.round(ageMs / 1_000))} s`;
  const minutes = Math.floor(ageMs / 60_000);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes > 0 ? `há ${hours} h ${restMinutes} min` : `há ${hours} h`;
}
