import { normalizeCoordinatePair } from "./coordinatePair";
import { normalizeDriverRating } from "./driverRating";

/**
 * Driver availability read normalization (fail-closed).
 *
 * `driver_availability` is the presence SSOT for dispatch eligibility, but
 * the read trusted the row shape: truthy non-booleans could present a
 * driver as online/available, an arbitrary string was cast to the ride-mode
 * union, invalid date strings were exposed as real timestamps, and a row
 * with an active ride could still report `online_available`. Only the
 * literal boolean `true` proves a flag; an active ride always wins over
 * availability; optional timestamps/mode only survive when they are inside
 * their contracts; and a row without a provable profile or update time is
 * not a presence reading at all.
 */

export type DriverAvailabilityState =
  | "offline"
  | "online_warming_up"
  | "online_available"
  | "busy";

export interface RawDriverAvailabilityRow {
  profile_id?: unknown;
  is_online?: unknown;
  is_available?: unknown;
  current_lat?: unknown;
  current_lng?: unknown;
  last_location_update?: unknown;
  last_seen_at?: unknown;
  active_ride_id?: unknown;
  busy_since?: unknown;
  active_ride_mode?: unknown;
  updated_at?: unknown;
}

export interface NormalizedDriverAvailability {
  profileId: string;
  isOnline: boolean;
  isAvailable: boolean;
  status: DriverAvailabilityState;
  currentLocation?: { lat: number; lng: number };
  lastLocationUpdate?: string;
  lastSeenAt?: string;
  activeRideId?: string;
  busySince?: string;
  activeRideMode?: "ride" | "motoboy";
  updatedAt: string;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function validDateString(value: unknown): string | undefined {
  return typeof value === "string" &&
    value.trim() !== "" &&
    !Number.isNaN(Date.parse(value))
    ? value
    : undefined;
}

export function normalizeDriverAvailability(
  row: RawDriverAvailabilityRow | null | undefined,
): NormalizedDriverAvailability | null {
  if (!row) return null;

  const profileId = nonEmptyString(row.profile_id);
  const updatedAt = validDateString(row.updated_at);
  if (!profileId || !updatedAt) return null;

  const activeRideId = nonEmptyString(row.active_ride_id);
  const isOnline = row.is_online === true;
  // An active ride makes the driver busy even if a stale/dirty row still
  // carries is_available=true: nobody with a ride in progress is available
  // for another one.
  const isAvailable =
    isOnline && row.is_available === true && activeRideId === undefined;
  const status: DriverAvailabilityState = !isOnline
    ? "offline"
    : activeRideId !== undefined
      ? "busy"
      : isAvailable
        ? "online_available"
        : "online_warming_up";

  const coords = normalizeCoordinatePair(
    typeof row.current_lat === "number" ? row.current_lat : undefined,
    typeof row.current_lng === "number" ? row.current_lng : undefined,
  );

  return {
    profileId,
    isOnline,
    isAvailable,
    status,
    currentLocation:
      coords.lat != null && coords.lng != null
        ? { lat: coords.lat, lng: coords.lng }
        : undefined,
    lastLocationUpdate: validDateString(row.last_location_update),
    lastSeenAt: validDateString(row.last_seen_at),
    activeRideId,
    busySince: validDateString(row.busy_since),
    activeRideMode:
      row.active_ride_mode === "ride" || row.active_ride_mode === "motoboy"
        ? row.active_ride_mode
        : undefined,
    updatedAt,
  };
}

export interface RawAvailableDriverRow {
  profile_id?: unknown;
  distance_km?: unknown;
  rating?: unknown;
  current_lat?: unknown;
  current_lng?: unknown;
  last_seen_at?: unknown;
}

export interface NormalizedAvailableDriver {
  profileId: string;
  distance: number;
  rating: number;
  currentLocation: { lat: number; lng: number };
  lastSeenAt: string;
}

/**
 * One dispatch candidate from the available-drivers RPC. The RPC already
 * filters server-side, but the client never lets a dirty row invent a
 * candidate: profile, a real coordinate pair, a finite non-negative
 * distance and a provable last-seen timestamp are all required; the rating
 * goes through the shared 0–5 barrier (invalid = 0, never a raw 99/NaN).
 */
export function normalizeAvailableDriver(
  row: RawAvailableDriverRow | null | undefined,
): NormalizedAvailableDriver | null {
  if (!row) return null;

  const profileId = nonEmptyString(row.profile_id);
  const lastSeenAt = validDateString(row.last_seen_at);
  if (!profileId || !lastSeenAt) return null;

  // Absent values must never become 0 (an invented distance/location), so
  // they convert to NaN and the barriers below refuse them.
  const coords = normalizeCoordinatePair(
    row.current_lat == null ? Number.NaN : Number(row.current_lat),
    row.current_lng == null ? Number.NaN : Number(row.current_lng),
  );
  if (coords.lat == null || coords.lng == null) return null;

  const distance =
    typeof row.distance_km === "string" && row.distance_km.trim() !== ""
      ? Number(row.distance_km)
      : row.distance_km;
  if (typeof distance !== "number" || !Number.isFinite(distance) || distance < 0) {
    return null;
  }

  return {
    profileId,
    distance,
    rating: normalizeDriverRating(row.rating),
    currentLocation: { lat: coords.lat, lng: coords.lng },
    lastSeenAt,
  };
}
