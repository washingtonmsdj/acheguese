import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const issueTypes = read("src/core/community-issues/domain/types.ts");
const issueService = read(
  "src/core/community-issues/services/CommunityIssueService.ts",
);
const adminIssues = read(
  "src/core/admin/services/AdminCommunityIssuesService.ts",
);
const freezeMigration = read(
  "supabase/migrations/20261212270000_community_issue_comments_count_freeze.sql",
);
const auditSql = read("tools/supabase/audit-community-issue-counters.sql");
const issueRuntime = read(
  "supabase/migrations/20260713133000_harden_community_issue_runtime.sql",
);

// Onda 9 — decisao do mantenedor do comments_count da issue civica.
// support_count/report_count sao recalculados por triggers sobre as
// tabelas-fonte (supports/reports). comments_count nao tem fonte: a
// unica tabela de comentarios da linhagem e public.comments, cuja FK
// aponta pra posts. A decisao travada aqui: contador aposentado no app
// e congelado no banco — nada de trigger de contagem sem tabela, nada
// de numero exibido sem fonte.
describe("comments_count da issue: decisao do mantenedor (onda 9)", () => {
  it("os irmaos tem mantenedor real (premissa da decisao)", () => {
    expect(issueRuntime).toContain(
      "private.sync_community_issue_support_count()",
    );
    expect(issueRuntime).toContain(
      "private.sync_community_issue_report_count()",
    );
    expect(issueRuntime).toContain(
      "FROM public.community_issue_supports support",
    );
    expect(issueRuntime).toContain("FROM public.community_issue_reports report");
    // Nenhum sync de comments_count existe na migration dona das issues.
    expect(issueRuntime).not.toContain("sync_community_issue_comments");
  });

  it("tipo da issue nao carrega mais o contador sem fonte", () => {
    expect(issueTypes).not.toContain("comments_count: number;");
    expect(issueTypes).toContain("support_count: number;");
    expect(issueTypes).toContain("report_count: number;");
  });

  it("servico da issue nao seleciona nem mapeia comments_count", () => {
    expect(issueService).not.toContain("row.comments_count");
    expect(issueService).not.toContain('"comments_count"');
    expect(issueService).toContain(
      "support_count: sanitizePostCount(row.support_count)",
    );
    expect(issueService).toContain(
      "report_count: sanitizePostCount(row.report_count)",
    );
  });

  it("admin de issues tambem nao carrega o contador", () => {
    expect(adminIssues).not.toContain("row.comments_count");
    expect(adminIssues).not.toContain("comments_count: number;");
    expect(adminIssues).toContain(
      "support_count: sanitizePostCount(row.support_count)",
    );
  });

  it("banco congela: INSERT nasce 0 e UPDATE sem flag interna levanta excecao", () => {
    expect(freezeMigration).toContain(
      "private.guard_community_issue_comments_count()",
    );
    expect(freezeMigration).toContain("NEW.comments_count := 0;");
    expect(freezeMigration).toContain(
      "NEW.comments_count IS DISTINCT FROM OLD.comments_count",
    );
    expect(freezeMigration).toContain(
      "current_setting('acheguese.internal_social_write', TRUE)",
    );
    expect(freezeMigration).toContain(
      "RAISE EXCEPTION 'issue_comments_count_has_no_maintainer'",
    );
    expect(freezeMigration).toContain(
      "CREATE TRIGGER trg_guard_community_issue_comments_count",
    );
    expect(freezeMigration).toContain(
      "BEFORE INSERT OR UPDATE ON public.community_issues",
    );
    expect(freezeMigration).toContain(
      "REVOKE ALL ON FUNCTION private.guard_community_issue_comments_count()",
    );
  });

  it("auditoria lista os orfaos (> 0) com os dois caminhos da decisao", () => {
    expect(auditSql).toContain("community_issues_comments_count_orphans");
    expect(auditSql).toContain("comments_count > 0");
    expect(auditSql).toContain("acheguese.internal_social_write = 'on'");
  });
});
