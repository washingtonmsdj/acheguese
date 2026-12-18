/**
 * Stop/idempotence logic for the Business lifecycle E2E cleanup.
 *
 * Root cause of the 180s lifecycle timeout (88 successful
 * `deactivateBusiness` calls in ~3min, zero 500/57014): the cleanup
 * selection matched fixtures by name prefix only, with no status filter.
 * Deactivation does not delete or rename the row, so every fixture ever
 * created stayed in the selection forever and was re-deactivated on every
 * run (pre-cleanup and finally-cleanup), growing until the serial broker
 * calls alone exceeded the test timeout.
 *
 * The plan below is the single decision point: a fixture is deactivated
 * only while it is not already in a terminal (inactive/deleted) state,
 * each profile_id at most once per cleanup, and never more than
 * MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP broker calls per
 * invocation — excess active fixtures are reported as `deferred` so the
 * caller fails fast with a clear message after draining a bounded batch,
 * instead of looping until the test timeout.
 */

export const MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP = 10;

/** Statuses that still need the broker lifecycle command. */
export const BUSINESS_FIXTURE_CLEANUP_STATUSES = [
  "active",
  "pending",
  "suspended",
] as const;

const TERMINAL_BUSINESS_STATUSES = new Set(["inactive", "deleted"]);

export type BusinessFixtureRow = {
  profile_id: string | null;
  business_name: string | null;
  status: string | null;
};

export type BusinessFixtureCleanupPlan = {
  /** Fixtures to deactivate now, deduped by profile_id, capped. */
  toDeactivate: Array<BusinessFixtureRow & { profile_id: string }>;
  /** Already inactive/deleted: success was reached in a prior run. */
  skippedTerminal: BusinessFixtureRow[];
  /** Still active beyond the per-cleanup cap; drain on the next run. */
  deferred: BusinessFixtureRow[];
};

export function planBusinessFixtureCleanup(
  rows: readonly BusinessFixtureRow[],
  businessPrefix: string,
  maxDeactivations: number = MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP,
): BusinessFixtureCleanupPlan {
  if (!Number.isInteger(maxDeactivations) || maxDeactivations < 1) {
    throw new Error("Cleanup cap must be a positive integer.");
  }

  const seenProfileIds = new Set<string>();
  const pending: Array<BusinessFixtureRow & { profile_id: string }> = [];
  const skippedTerminal: BusinessFixtureRow[] = [];

  for (const row of rows) {
    if (
      !row.profile_id ||
      !String(row.business_name).startsWith(businessPrefix)
    ) {
      throw new Error(
        "Cleanup recusado para empresa fora do prefixo tecnico G6.",
      );
    }

    // Idempotence: a fixture already inactive/deleted reached the desired
    // end state in an earlier run; never feed it back to the broker.
    if (TERMINAL_BUSINESS_STATUSES.has(String(row.status))) {
      skippedTerminal.push(row);
      continue;
    }

    // One broker call per profile per cleanup, even if the selection
    // returns duplicate rows for the same fixture.
    if (seenProfileIds.has(row.profile_id)) continue;
    seenProfileIds.add(row.profile_id);
    pending.push(row as BusinessFixtureRow & { profile_id: string });
  }

  return {
    toDeactivate: pending.slice(0, maxDeactivations),
    skippedTerminal,
    deferred: pending.slice(maxDeactivations),
  };
}
