/**
 * Recent pickup location read normalization (fail-closed).
 *
 * `BoardingPointService` mapped the rows of the recent-pickups read (a
 * `ride_requests` query with an embedded `locations` join) with one integral
 * cast — `(data ?? []) as unknown as RecentPickupLocationRow[]` — so no field
 * was ever proven: a non-string `name` flowed into the summary and into the
 * type classifier, a non-string `full_name` became the displayed address, a
 * non-string id became an aggregation key, and a join shaped differently
 * than expected (object vs array vs scalar) was trusted blindly.
 *
 * A row only resolves when the joined location is proven: an object (or the
 * first element of the array form PostgREST may return) whose `name` is a
 * non-empty string. Optional join fields (`id`, `full_name`, `type`,
 * `geographic_path`) are kept only when they are non-empty strings; anything
 * else becomes absence, never a coerced value. `pickup_location_id` is a
 * non-empty string or null. The aggregation key is the proven pickup id,
 * falling back to the proven join id — a row with neither does not resolve
 * into a boarding point.
 */

export interface ResolvedPickupLocation {
  id?: string;
  name: string;
  fullName?: string;
  type?: string;
  geographicPath?: string;
}

export interface ResolvedRecentPickupLocation {
  pickupLocationId: string | null;
  location: ResolvedPickupLocation;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function optionalNonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function resolvePickupLocationJoin(
  value: unknown,
): ResolvedPickupLocation | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!isRecord(candidate)) return null;

  const name = nonEmptyString(candidate.name);
  if (!name) return null;

  return {
    id: optionalNonEmptyString(candidate.id),
    name,
    fullName: optionalNonEmptyString(candidate.full_name),
    type: optionalNonEmptyString(candidate.type),
    geographicPath: optionalNonEmptyString(candidate.geographic_path),
  };
}

export function resolveRecentPickupLocationRow(
  row: unknown,
): ResolvedRecentPickupLocation | null {
  if (!isRecord(row)) return null;

  const location = resolvePickupLocationJoin(row.pickup_location);
  if (!location) return null;

  return {
    pickupLocationId: nonEmptyString(row.pickup_location_id),
    location,
  };
}

export function resolveRecentPickupLocationRows(
  data: unknown,
): ResolvedRecentPickupLocation[] {
  if (!Array.isArray(data)) return [];
  const resolved: ResolvedRecentPickupLocation[] = [];
  for (const row of data) {
    const proven = resolveRecentPickupLocationRow(row);
    if (proven) resolved.push(proven);
  }
  return resolved;
}

export function resolveBoardingPointLocationId(
  row: ResolvedRecentPickupLocation,
): string | null {
  return row.pickupLocationId ?? row.location.id ?? null;
}

export const DEFAULT_BOARDING_POINT_LIMIT = 20;

export function normalizeBoardingPointLimit(
  value: unknown,
  fallback: number = DEFAULT_BOARDING_POINT_LIMIT,
): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.max(1, Math.floor(value));
  }
  return fallback;
}
