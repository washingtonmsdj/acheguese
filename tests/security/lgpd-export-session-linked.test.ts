import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const handler = read("supabase/functions/user-export-data/index.ts");
const matrix = JSON.parse(
  read("docs/09-reference/governance/privacy/LGPD_EXPORT_MATRIX.json"),
);
const contract = JSON.parse(
  read(
    "docs/09-reference/governance/privacy/LGPD_EXPORT_CERTIFICATION_CONTRACT.json",
  ),
);

type Section = {
  section: string;
  sources: string[];
  scope: string;
  notes?: string;
};
const sections = matrix.sections as Section[];
const bySection = (name: string) =>
  sections.find((entry) => entry.section === name);

describe("LGPD export session-linked analytics", () => {
  it("exports anonymous events bound to the subject by session", () => {
    // Sessions are collected before events so their ids can bind the
    // anonymous (user_id NULL) rows the erasure purge also deletes.
    expect(handler.indexOf("const analyticsSessions")).toBeLessThan(
      handler.indexOf('"analytics_events:session"'),
    );
    expect(handler).toContain(
      'query.in("session_id", chunk).is("user_id", null)',
    );
    expect(handler).toContain(
      'dedupeRows("analytics_events", [',
    );
  });

  it("never pulls another identified subject through a shared session", () => {
    const sessionQuery = handler.slice(
      handler.indexOf('"analytics_events:session"'),
    );
    // The only session-scoped analytics query is pinned to NULL user rows.
    expect(sessionQuery).toContain('.is("user_id", null)');
    expect(handler).not.toMatch(
      /in\("session_id", chunk\)(?!\.is\("user_id", null\))/,
    );
  });

  it("classifies analytics scope and education sources in the matrix", () => {
    const analytics = bySection("analytics");
    expect(analytics?.scope).toBe(
      "rows-where-user_id-is-subject-or-null-user-session-bound-to-subject",
    );
    const education = bySection("education_leads_and_analytics");
    expect(education?.scope).toBe("excluded");
    expect(education?.sources).toEqual([
      "public.education_leads",
      "public.education_lead_events",
      "public.education_analytics_events",
    ]);
    // No handler query may reach the education ledger from self-service.
    expect(handler).not.toContain("education_leads");
    expect(handler).not.toContain("education_analytics_events");
  });

  it("requires both scenarios before release certification", () => {
    const ids = new Set(
      contract.requiredScenarios.map((entry: { id: string }) => entry.id),
    );
    expect(ids.has("session-linked-analytics")).toBe(true);
    expect(ids.has("education-ledger-isolation")).toBe(true);
    expect(contract.forbidden).toContain(
      "education-lead-email-or-phone-correlation",
    );
    expect(contract.forbidden).toContain(
      "session-linkage-pulling-identified-third-party-events",
    );
    // This lane does not promote rollout.
    expect(contract.runtimeEnabled).toBe(false);
    expect(contract.releaseCertified).toBe(false);
  });
});
