import type { DriverDataRecord } from "@/core/mobility/types/DriverDataRecord";

/**
 * Driver identity record normalization (fail-closed).
 *
 * The admin bootstrap path of `useDriverProfileIdentity` received the
 * driver record as untyped jsonb and adopted it with one integral cast —
 * `result.data as unknown as DriverDataRecord`. The payload really is
 * unproven by construction: the RPC `mobility_rpc_ensure_admin_driver_profile`
 * (migration 20260910064706) returns `{ success, data: to_jsonb(driver_data) }`
 * and `MobilityRpcService.ensureAdminDriverProfile` itself declares
 * `data?: Record<string, unknown>`. No field was ever proven before the
 * record became the official driver identity of the session:
 *
 * - a non-string `profile_id` (object, number) was fed to
 *   `DriverAvailabilityService.getStatus` and became `driverProfileId` —
 *   any truthy value "proved" registration (`isRegistered`);
 * - a string `"false"` in `can_do_rides`/`can_do_delivery` is truthy, so
 *   the badges of the driver layouts and `DriverGuard` treated a disabled
 *   capability as enabled — an access decision on an unproven field;
 * - an unproven `is_verified`/`is_suspended` decided the service status
 *   shown by `getMobilityServiceStatus`;
 * - a dirty `rating` (string, NaN, 99) and fractional/negative counters
 *   were rendered as the driver's official stats in the dashboard base
 *   and in the Central hub.
 *
 * The record only resolves when `profile_id` — the identity key every
 * consumer keys on — is a non-empty string; without it there is no
 * identity to adopt (null). Every other field of the identity contract
 * (the `DRIVER_RUNTIME_IDENTITY_SELECT` set of `MobilityRuntimeService`,
 * plus the availability trio the hook overwrites canonically) is then
 * proven per field against the stored contract of `driver_data`
 * (creation migration 20260418070000 + generated types): booleans are
 * actual booleans, `rating` is a finite number inside the CHECK range
 * 0–5, the ride counters are integers >= 0 (INTEGER columns with
 * CHECK >= 0), `acceptance_rate`/`cancellation_rate` are finite numbers
 * inside the CHECK range 0–100, vehicle/license texts are strings, and
 * the date fields are strings that parse as dates. A field that does not
 * match becomes null — absence, the type's own language — never a
 * coerced value, exactly like the nullable fields of the other
 * fail-closed barriers of this module. Fields outside the identity
 * contract (`id`, `current_location`, `vehicle`, ...) pass through under
 * the open index signature of `DriverDataRecord`, exactly as the typed
 * `getDriverData` path returns them.
 *
 * Since onda42 the partial summary resolves here too, under its own
 * decided contract: `MobilityQueries.getDriverData` selects exactly
 * six fields (`profile_id`, `rating`, `total_rides`, `is_verified`,
 * `created_at`, `updated_at`), returns `unknown`, and
 * `DriverService.getDriverProfile` adopted that payload with an
 * integral cast (`as DriverDataRecord | null`) — the declared type
 * promised the whole stored record while no field was proven:
 * `is_verified` as the string "false" is truthy and slipped through
 * the mapper's `?? false` as the profile's boolean badge, raw
 * `created_at`/`updated_at` became the official dates, and a row of
 * another profile was never refused. `resolveDriverDataSummary`
 * proves exactly the six projected fields — no field outside the
 * projection is born in the summary — and the row only resolves when
 * its proven `profile_id` is the requested profile.
 *
 * Since onda47 the stats summary resolves here too:
 * `MobilityQueries.getDriverStatsDetailed` selects thirteen fields and
 * returns `unknown`, and `DriverService.getDriverStats` adopted that
 * payload with an integral cast (`as Partial<DriverDataRecord> | null`)
 * — a row of another profile was never refused, so another driver's
 * rating/ride count was born as the requested driver's stats, and any
 * truthy non-record payload "proved" stats existed (0/0 plus the
 * earnings sum). `resolveDriverStatsSummary` proves exactly the fields
 * the service consumes (`profile_id`, `rating`, `total_rides`) under
 * the same stored contract as the summary above — no field outside
 * that set is born — and the row only resolves when its proven
 * `profile_id` is the requested profile.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function nullableDateString(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  return Number.isNaN(Date.parse(value)) ? null : value;
}

function nullableFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function nullableRating(value: unknown): number | null {
  const rating = nullableFiniteNumber(value);
  if (rating === null) return null;
  return rating >= 0 && rating <= 5 ? rating : null;
}

function nullableRideCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function nullableRate(value: unknown): number | null {
  const rate = nullableFiniteNumber(value);
  if (rate === null) return null;
  return rate >= 0 && rate <= 100 ? rate : null;
}

export function resolveDriverDataRecord(
  data: unknown,
): DriverDataRecord | null {
  if (!isRecord(data)) return null;

  const profileId = data.profile_id;
  if (typeof profileId !== "string" || profileId.length === 0) return null;

  return {
    ...data,
    profile_id: profileId,
    is_online: nullableBoolean(data.is_online),
    is_available: nullableBoolean(data.is_available),
    is_verified: nullableBoolean(data.is_verified),
    is_suspended: nullableBoolean(data.is_suspended),
    subscription_active: nullableBoolean(data.subscription_active),
    documents_verified: nullableBoolean(data.documents_verified),
    can_do_rides: nullableBoolean(data.can_do_rides),
    can_do_delivery: nullableBoolean(data.can_do_delivery),
    rating: nullableRating(data.rating),
    total_rides: nullableRideCount(data.total_rides),
    total_rides_completed: nullableRideCount(data.total_rides_completed),
    total_rides_cancelled: nullableRideCount(data.total_rides_cancelled),
    acceptance_rate: nullableRate(data.acceptance_rate),
    cancellation_rate: nullableRate(data.cancellation_rate),
    vehicle_year: nullableFiniteNumber(data.vehicle_year),
    license_number: nullableString(data.license_number),
    license_category: nullableString(data.license_category),
    license_state: nullableString(data.license_state),
    vehicle_type: nullableString(data.vehicle_type),
    vehicle_plate: nullableString(data.vehicle_plate),
    vehicle_model: nullableString(data.vehicle_model),
    vehicle_color: nullableString(data.vehicle_color),
    background_check_status: nullableString(data.background_check_status),
    license_expiry: nullableDateString(data.license_expiry),
    documents_verified_at: nullableDateString(data.documents_verified_at),
    background_check_date: nullableDateString(data.background_check_date),
    last_location_update: nullableDateString(data.last_location_update),
    created_at: nullableDateString(data.created_at),
    updated_at: nullableDateString(data.updated_at),
  };
}

/**
 * The partial contract of the narrow projection of
 * `MobilityQueries.getDriverData` (onda42): exactly the six selected
 * fields, each proven per field; a field that does not match the
 * stored contract becomes null (absence), never a coerced value.
 */
export interface DriverDataSummary {
  profile_id: string;
  rating: number | null;
  total_rides: number | null;
  is_verified: boolean | null;
  created_at: string | null;
  updated_at: string | null;
}

export function resolveDriverDataSummary(
  data: unknown,
  expectedProfileId: string,
): DriverDataSummary | null {
  if (!isRecord(data)) return null;

  const profileId = data.profile_id;
  if (
    typeof profileId !== "string" ||
    profileId.length === 0 ||
    profileId !== expectedProfileId
  ) {
    return null;
  }

  return {
    profile_id: profileId,
    rating: nullableRating(data.rating),
    total_rides: nullableRideCount(data.total_rides),
    is_verified: nullableBoolean(data.is_verified),
    created_at: nullableDateString(data.created_at),
    updated_at: nullableDateString(data.updated_at),
  };
}

/**
 * The partial contract consumed by `DriverService.getDriverStats`
 * (onda47): exactly `profile_id`, `rating` and `total_rides` of the
 * `getDriverStatsDetailed` projection, each proven per field; a field
 * that does not match the stored contract becomes null (absence),
 * never a coerced value.
 */
export interface DriverStatsSummary {
  profile_id: string;
  rating: number | null;
  total_rides: number | null;
}

export function resolveDriverStatsSummary(
  data: unknown,
  expectedProfileId: string,
): DriverStatsSummary | null {
  if (!isRecord(data)) return null;

  const profileId = data.profile_id;
  if (
    typeof profileId !== "string" ||
    profileId.length === 0 ||
    profileId !== expectedProfileId
  ) {
    return null;
  }

  return {
    profile_id: profileId,
    rating: nullableRating(data.rating),
    total_rides: nullableRideCount(data.total_rides),
  };
}
