import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  resolve(process.cwd(), "tests/e2e/business-lifecycle-authenticated.spec.ts"),
  "utf8",
);

describe("Business authenticated E2E cleanup boundary", () => {
  it("cleans Business fixtures through the canonical profile broker", () => {
    expect(source).toContain("invokeSupabaseBroker");
    expect(source).toContain('action: "deactivateBusiness"');
    expect(source).toContain('functionName: "profile-rpc"');
    expect(source).toContain("await deactivateBusinessFixture(client, business.profile_id)");
  });

  it("never re-feeds inactive fixtures to the broker (cleanup loop regression)", () => {
    // Selection must exclude terminal fixtures at the query and again in
    // the shared plan (dedupe + cap); a name-only selection re-deactivated
    // 88 already-inactive fixtures per run until the 180s timeout.
    expect(source).toContain('.in("status", [...BUSINESS_FIXTURE_CLEANUP_STATUSES])');
    expect(source).toContain("planBusinessFixtureCleanup(businesses ?? [], BUSINESS_PREFIX)");
    expect(source).toContain("plan.deferred.length > 0");
  });

  it("keeps Profile entirely behind its broker boundary", () => {
    expect(source).not.toMatch(/\.from\(["']profiles["']\)/);
  });

  it("keeps business_data direct access read-only in this E2E", () => {
    expect(source).toContain('.from("business_data")');
    for (const mutation of ["insert", "update", "upsert", "delete"]) {
      expect(source).not.toMatch(
        new RegExp(
          `\\.from\\(["']business_data["']\\)[\\s\\S]{0,240}?\\.${mutation}\\(`,
        ),
      );
    }
  });
});
