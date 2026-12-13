import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const adapter = read("src/core/posts/adapters/PostAdapter.ts");
const card = read(
  "src/core/community-feed/components/UnifiedPostCard/index.tsx",
);
const issueService = read(
  "src/core/community-issues/services/CommunityIssueService.ts",
);
const issueSupport = read("src/core/community-issues/hooks/useIssueSupport.ts");
const adminIssues = read(
  "src/core/admin/services/AdminCommunityIssuesService.ts",
);
const adminAlerts = read(
  "src/core/admin/services/AdminCommunityAlertsService.ts",
);
const alertService = read(
  "src/core/community/alerts/services/CommunityAlertService.ts",
);
const migration = read(
  "supabase/migrations/20261212650000_community_issue_counters_nonnegative_checks.sql",
);

describe("upvotes/contadores cívicos: fiação das barreiras (onda 6)", () => {
  it("PostAdapter saneia o upvotes do civic report", () => {
    expect(adapter).toContain("upvotes: sanitizePostCount(report.upvotes)");
    expect(adapter).not.toContain("upvotes: report.upvotes,");
  });

  it("UnifiedPostCard não mantém contador local de upvotes (onda 7)", () => {
    // O contador local (+1 por clique, sem toggle/persistência) foi
    // removido na onda 7 — a trava detalhada do novo contrato vive em
    // upvotePersistenceWiring.spec.ts.
    expect(card).not.toContain("nextUpvoteCount");
    expect(card).not.toContain("useState(post.upvotes || 0)");
    expect(card).not.toContain("upvotesCount + 1");
  });

  it("CommunityIssueService saneia os contadores com mantenedor na leitura", () => {
    expect(issueService).toContain(
      "support_count: sanitizePostCount(row.support_count)",
    );
    expect(issueService).toContain(
      "report_count: sanitizePostCount(row.report_count)",
    );
    expect(issueService).not.toContain("support_count: row.support_count ?? 0");
    // comments_count saiu do contrato na onda 9 (sem mantenedor nem
    // consumidor) — a trava da decisao vive em
    // issueCommentsCountDecision.spec.ts.
    expect(issueService).not.toContain("row.comments_count");
  });

  it("toggle de apoio recusa new_count NaN/negativo (typeof number passava)", () => {
    expect(issueService).toContain("!Number.isFinite(result.new_count)");
    expect(issueService).toContain("result.new_count < 0");
    expect(issueService).toContain(
      "new_count: sanitizePostCount(result.new_count)",
    );
  });

  it("useIssueSupport saneia o contador inicial", () => {
    expect(issueSupport).toContain("sanitizePostCount(initialSupportCount)");
    expect(issueSupport).not.toContain("useState(initialSupportCount)");
  });

  it("admin de issues/alertas e serviço de alertas saneiam os contadores", () => {
    expect(adminIssues).toContain(
      "support_count: sanitizePostCount(row.support_count)",
    );
    expect(adminIssues).toContain(
      "report_count: sanitizePostCount(row.report_count)",
    );
    expect(adminAlerts).toContain(
      "report_count: sanitizePostCount(row.report_count)",
    );
    expect(adminAlerts).not.toContain("report_count: row.report_count,");
    expect(alertService).toContain(
      "report_count: sanitizePostCount(row.report_count)",
    );
    expect(alertService).toContain(
      "edit_count: sanitizePostCount(row.edit_count)",
    );
  });

  it("banco: CHECKs NOT VALID dos 3 contadores da issue cívica", () => {
    expect(migration).toContain(
      "community_issues_support_count_non_negative",
    );
    expect(migration).toContain(
      "community_issues_comments_count_non_negative",
    );
    expect(migration).toContain("community_issues_report_count_non_negative");
    expect(migration.match(/>= 0\) NOT VALID;/g)?.length).toBe(3);
  });
});
