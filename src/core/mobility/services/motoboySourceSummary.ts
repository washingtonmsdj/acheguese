/**
 * Motoboy source summaries normalization (fail-closed, onda43/44).
 *
 * `MotoboySourceResolverService` adopted three narrow projections with
 * integral casts and no spec anywhere in the repo:
 * `getLocationSummaryById` (`data as SourceLocationSummary | null`,
 * `locations`: id/name/full_name/metadata) and the two
 * `business_data` readers (`data as SourceBusinessDataSummary | null`,
 * id/profile_id/business_name/location_id/business_city). No field was
 * ever proven before the row became the pickup source of
 * `CreateDeliveryModal` / `RequestMotoboyButton`:
 *
 * - a numeric/object `location_id` was adopted as the pickup territory
 *   (`sourceBusiness.location_id ?? locationId`), and an empty string
 *   also won that `??` over the active location;
 * - a dirty `metadata` (array, string) was handed to the coordinate
 *   extractor as if it were the stored jsonb object;
 * - a row of another location/business/profile was never refused —
 *   the summary did not have to be the row that was asked for.
 *
 * This module is the single source of the summary contracts and
 * their pure barrier, mirroring `driverDataRecord.ts` (ondas 39–42):
 * the row only resolves when its proven identity key is the requested
 * one (location `id`; business `id` or `profile_id`, per reader);
 * every other projected field is proven per field and a field that
 * does not match becomes null — absence, the summary type's own
 * language — never a coerced value. Fields outside the projection are
 * not born in the summary. `metadata` is only proven to be a plain
 * record; its contents (coordinates) stay proven downstream by the
 * caller's extractor, exactly as before.
 *
 * Onda44 closes the adjacent unproven reads of the same service:
 * the partial cast in `getProfileSummaryById` (a numeric/empty
 * `locationId`/`location_id` became the pickup territory, another
 * profile's row was never refused) and the raw `business_id`/
 * `plan_code` strings from `gastronomy_profiles`/
 * `user_subscriptions` (a dirty truthy value was returned typed as
 * string). Same barrier: proven identity for the profile summary,
 * non-empty-string proof for the two scalar reads. The scalar
 * projections carry no identity column, so only the value itself is
 * proven here — the row identity stays the query filter's word.
 */

export interface SourceBusinessDataSummary {
  id: string;
  profile_id: string | null;
  business_name: string | null;
  location_id: string | null;
  business_city: string | null;
}

export interface SourceLocationSummary {
  id: string;
  name: string | null;
  full_name: string | null;
  metadata: Record<string, unknown> | null;
}

export interface SourceProfileSummary {
  id: string;
  name: string | null;
  city: string | null;
  neighborhood: string | null;
  location_id: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Identity/foreign keys: an empty string is absence, never a key. */
function nullableId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function nullableMetadata(
  value: unknown,
): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

export function resolveSourceLocationSummary(
  data: unknown,
  expectedLocationId: string,
): SourceLocationSummary | null {
  if (!isRecord(data)) return null;

  const id = nullableId(data.id);
  if (id === null || id !== expectedLocationId) return null;

  return {
    id,
    name: nullableString(data.name),
    full_name: nullableString(data.full_name),
    metadata: nullableMetadata(data.metadata),
  };
}

/**
 * The business summary is read by two keys; the expected key names
 * which identity the row must prove. The other key is then just a
 * projected field (dirty becomes null).
 */
export type SourceBusinessDataExpectedKey =
  | { id: string }
  | { profileId: string };

export function resolveSourceBusinessDataSummary(
  data: unknown,
  expected: SourceBusinessDataExpectedKey,
): SourceBusinessDataSummary | null {
  if (!isRecord(data)) return null;

  const id = nullableId(data.id);
  if (id === null) return null;

  const profileId = nullableId(data.profile_id);
  if ("id" in expected) {
    if (id !== expected.id) return null;
  } else if (profileId === null || profileId !== expected.profileId) {
    return null;
  }

  return {
    id,
    profile_id: profileId,
    business_name: nullableString(data.business_name),
    location_id: nullableId(data.location_id),
    business_city: nullableString(data.business_city),
  };
}

/**
 * The profile summary is fed by `profileService.getProfileById`,
 * whose row shape is snake_case (`location_id`); the legacy partial
 * cast also read camelCase `locationId` with precedence. Both
 * spellings stay accepted, but only proven: a dirty/empty camelCase
 * value no longer wins over a proven snake_case territory, and a
 * row of another profile is refused.
 */
export function resolveSourceProfileSummary(
  data: unknown,
  expectedProfileId: string,
): SourceProfileSummary | null {
  if (!isRecord(data)) return null;

  const id = nullableId(data.id);
  if (id === null || id !== expectedProfileId) return null;

  return {
    id,
    name: nullableString(data.name),
    city: nullableString(data.city),
    neighborhood: nullableString(data.neighborhood),
    location_id: nullableId(data.locationId) ?? nullableId(data.location_id),
  };
}

/**
 * Scalar reads of the same service (`gastronomy_profiles.business_id`,
 * `user_subscriptions.plan_code`): only a proven non-empty string
 * resolves; a dirty truthy value (number, object, empty string)
 * becomes null — absence — never a value typed as string.
 */
export function resolveSourceBusinessId(data: unknown): string | null {
  return isRecord(data) ? nullableId(data.business_id) : null;
}

export function resolveSourcePlanCode(data: unknown): string | null {
  return isRecord(data) ? nullableId(data.plan_code) : null;
}
