import { describe, expect, it } from "vitest";
import {
  MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP,
  planBusinessFixtureCleanup,
  type BusinessFixtureRow,
} from "./e2e/helpers/businessFixtureCleanup";

const PREFIX = "G6 E2E Empresa Canonica";

function row(
  id: number,
  status: string | null,
  name = `${PREFIX} ${id}`,
): BusinessFixtureRow {
  return { profile_id: `profile-${id}`, business_name: name, status };
}

describe("planBusinessFixtureCleanup", () => {
  it("never re-feeds already inactive fixtures to the broker (88-success loop)", () => {
    // Regression: 88 fixtures deactivated successfully in prior runs stayed
    // in the name-only selection and were re-deactivated every run until
    // the 180s test timeout.
    const rows = Array.from({ length: 88 }, (_, i) => row(i, "inactive"));
    const plan = planBusinessFixtureCleanup(rows, PREFIX);
    expect(plan.toDeactivate).toEqual([]);
    expect(plan.skippedTerminal).toHaveLength(88);
    expect(plan.deferred).toEqual([]);
  });

  it("deactivates only the active fixture among inactive history", () => {
    const rows = [
      ...Array.from({ length: 88 }, (_, i) => row(i, "inactive")),
      row(999, "active"),
    ];
    const plan = planBusinessFixtureCleanup(rows, PREFIX);
    expect(plan.toDeactivate.map((r) => r.profile_id)).toEqual([
      "profile-999",
    ]);
  });

  it("treats deleted as terminal and pending/suspended as needing cleanup", () => {
    const plan = planBusinessFixtureCleanup(
      [row(1, "deleted"), row(2, "pending"), row(3, "suspended")],
      PREFIX,
    );
    expect(plan.skippedTerminal.map((r) => r.profile_id)).toEqual([
      "profile-1",
    ]);
    expect(plan.toDeactivate.map((r) => r.profile_id)).toEqual([
      "profile-2",
      "profile-3",
    ]);
  });

  it("dedupes duplicate rows for the same profile_id", () => {
    const plan = planBusinessFixtureCleanup(
      [row(1, "active"), row(1, "active"), row(1, "active")],
      PREFIX,
    );
    expect(plan.toDeactivate).toHaveLength(1);
  });

  it("caps broker calls per cleanup and defers the excess instead of looping", () => {
    const rows = Array.from({ length: 25 }, (_, i) => row(i, "active"));
    const plan = planBusinessFixtureCleanup(rows, PREFIX);
    expect(plan.toDeactivate).toHaveLength(
      MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP,
    );
    expect(plan.deferred).toHaveLength(
      25 - MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP,
    );
    // Draining: the next run sees the first batch inactive and proceeds.
    const nextRows = rows.map((r, i) =>
      i < MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP
        ? { ...r, status: "inactive" }
        : r,
    );
    const next = planBusinessFixtureCleanup(nextRows, PREFIX);
    expect(next.toDeactivate).toHaveLength(
      MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP,
    );
    expect(next.skippedTerminal).toHaveLength(
      MAX_BUSINESS_FIXTURE_DEACTIVATIONS_PER_CLEANUP,
    );
  });

  it("refuses fixtures outside the technical prefix or without profile_id", () => {
    expect(() =>
      planBusinessFixtureCleanup([row(1, "active", "Empresa Real")], PREFIX),
    ).toThrow(/fora do prefixo/);
    expect(() =>
      planBusinessFixtureCleanup(
        [{ profile_id: null, business_name: `${PREFIX} 1`, status: "active" }],
        PREFIX,
      ),
    ).toThrow(/fora do prefixo/);
  });

  it("rejects a non-positive cap", () => {
    expect(() => planBusinessFixtureCleanup([], PREFIX, 0)).toThrow(
      /positive integer/,
    );
  });
});
