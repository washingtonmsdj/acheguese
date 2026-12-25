/**
 * Driver moderation events normalization (fail-closed, onda45).
 *
 * `DriverModerationEventsService` adopted both reads of
 * `driver_moderation_events` with integral casts
 * (`(data ?? []) as DriverModerationEvent[]` in
 * `listLatestDecisionsByDriverProfiles`,
 * `(data || []) as DriverModerationEvent[]` in `listByDriverProfile`)
 * and a third cast for the admin-name hydration profiles. No field
 * was proven before a row became a moderation decision:
 *
 * - the consumer (`AdminDriverModerationService.getModerationRows`)
 *   reads any decision whose `action !== "approved"` as
 *   `"rejected"` — a leaked non-decision action (`suspended`, an
 *   unknown string) born through the cast would reject a driver
 *   who was never rejected;
 * - a row of another driver was never refused, so one driver's
 *   history/decision could be keyed/shown under another;
 * - dirty `id`/`created_at`/`metadata`/`admin_profile_id`/`reason`
 *   were adopted typed (object reason, array metadata, numeric
 *   admin id feeding the name lookup).
 *
 * This module is the single source of the event contract and its
 * pure barrier, mirroring `driverDataRecord.ts` (ondas 39-42) and
 * `motoboySourceSummary.ts` (ondas 43-44). The action vocabulary
 * mirrors the CHECK of
 * `supabase/migrations/20260419160000_create_driver_moderation_events.sql`.
 * A row only resolves when: `id` is a non-empty string,
 * `driver_profile_id` is one of the requested drivers, `action`
 * is in the allowed vocabulary (decisions only, for the latest-
 * decision read), and `created_at` is a parseable date string.
 * Remaining projected fields are proven per field: dirty becomes
 * absence (`null`, or `{}` for the NOT NULL jsonb `metadata`),
 * never a coerced value. Fields outside the projection are not
 * born in the event. `admin_name` is hydration, not row data, and
 * is never taken from the row.
 */

export const DRIVER_MODERATION_ACTIONS = [
  "approved",
  "rejected",
  "suspended",
  "reactivated",
  "set_online",
  "set_offline",
] as const;

export type DriverModerationAction =
  (typeof DRIVER_MODERATION_ACTIONS)[number];

/** Actions that are a registration decision (latest-decision read). */
export const DRIVER_MODERATION_DECISION_ACTIONS = [
  "approved",
  "rejected",
] as const satisfies readonly DriverModerationAction[];

export interface DriverModerationEvent {
  id: string;
  driver_profile_id: string;
  admin_profile_id: string | null;
  action: DriverModerationAction;
  reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  admin_name?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function resolveDriverModerationEvent(
  value: unknown,
  expectedDriverProfileIds: readonly string[],
  allowedActions: readonly DriverModerationAction[] = DRIVER_MODERATION_ACTIONS,
): DriverModerationEvent | null {
  if (!isRecord(value)) return null;

  const id = nullableId(value.id);
  const driverProfileId = nullableId(value.driver_profile_id);
  if (!id || !driverProfileId) return null;
  if (!expectedDriverProfileIds.includes(driverProfileId)) return null;

  const action = allowedActions.find(
    (candidate) => candidate === value.action,
  );
  if (!action) return null;

  if (
    typeof value.created_at !== "string" ||
    Number.isNaN(new Date(value.created_at).getTime())
  ) {
    return null;
  }

  return {
    id,
    driver_profile_id: driverProfileId,
    admin_profile_id: nullableId(value.admin_profile_id),
    action,
    reason: typeof value.reason === "string" ? value.reason : null,
    metadata: isRecord(value.metadata) ? value.metadata : {},
    created_at: value.created_at,
  };
}

export function resolveDriverModerationEvents(
  value: unknown,
  expectedDriverProfileIds: readonly string[],
  allowedActions: readonly DriverModerationAction[] = DRIVER_MODERATION_ACTIONS,
): DriverModerationEvent[] {
  if (!Array.isArray(value)) return [];
  const events: DriverModerationEvent[] = [];
  for (const row of value) {
    const event = resolveDriverModerationEvent(
      row,
      expectedDriverProfileIds,
      allowedActions,
    );
    if (event) events.push(event);
  }
  return events;
}

/**
 * Admin-name hydration profiles: only requested admins, only a
 * proven non-empty string name (trimmed — the real name, never a
 * padded or invented label). Anything else is absence: the caller
 * leaves `admin_name` undefined, never falls back to "Admin".
 */
export function resolveModerationAdminNames(
  value: unknown,
  expectedAdminProfileIds: readonly string[],
): Map<string, string> {
  const names = new Map<string, string>();
  if (!Array.isArray(value)) return names;
  for (const row of value) {
    if (!isRecord(row)) continue;
    const id = nullableId(row.id);
    if (!id || !expectedAdminProfileIds.includes(id)) continue;
    if (typeof row.name === "string" && row.name.trim().length > 0) {
      names.set(id, row.name.trim());
    }
  }
  return names;
}
