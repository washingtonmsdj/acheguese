import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 23 — portão de escrita da denúncia de demanda
// (CommunityIssueService.reportIssue).
//
// A auditoria: o insert gravava issue_id e reason crus — o motivo
// era só tipo TS e fora do conjunto só morria no trigger vigente
// (20260713133000, guard_community_issue_report) com o erro
// codificado 'invalid_community_issue_report_reason' (22023, em
// inglês); o id malformado morria no 22P02 do Postgres. O conjunto
// do portão é o do tipo do domínio, idêntico ao do trigger.

const insertCalls: Array<{ table: string; payload: unknown }> = [];

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => ({
      insert: (payload: unknown) => {
        insertCalls.push({ table, payload });
        return Promise.resolve({ error: null });
      },
    }),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import {
  ISSUE_REPORT_REASONS,
  assertValidIssueReportId,
  assertValidIssueReportReason,
} from "../issueReportWriteGate";
import { communityIssueService } from "./CommunityIssueService";

const ISSUE_ID = "55555555-5555-4555-8555-555555555555";

describe("issueReportWriteGate — puros", () => {
  it("conjunto = o do trigger vigente do banco", () => {
    const migration = readFileSync(
      "supabase/migrations/20260713133000_harden_community_issue_runtime.sql",
      "utf8",
    );
    expect(migration).toContain("invalid_community_issue_report_reason");
    for (const reason of ISSUE_REPORT_REASONS) {
      expect(migration).toContain(`'${reason}'`);
    }
    expect(ISSUE_REPORT_REASONS).toEqual([
      "duplicate",
      "false_report",
      "inappropriate_content",
      "spam",
      "other",
    ]);
  });

  it("motivo: só o conjunto fechado", () => {
    for (const reason of ISSUE_REPORT_REASONS) {
      expect(assertValidIssueReportReason(reason)).toBe(reason);
    }
    expect(() => assertValidIssueReportReason("motivo-inventado")).toThrow();
    expect(() => assertValidIssueReportReason("")).toThrow();
    expect(() => assertValidIssueReportReason(undefined)).toThrow();
  });

  it("issue_id: só UUID", () => {
    expect(assertValidIssueReportId(ISSUE_ID)).toBe(ISSUE_ID);
    expect(() => assertValidIssueReportId("nao-e-uuid")).toThrow();
    expect(() => assertValidIssueReportId("")).toThrow();
  });
});

describe("CommunityIssueService.reportIssue — escrita julgada antes do insert", () => {
  beforeEach(() => {
    insertCalls.length = 0;
  });

  it("denúncia válida grava issue_id e motivo julgados", async () => {
    const ok = await communityIssueService.reportIssue({
      issue_id: ISSUE_ID,
      reason: "duplicate",
    });
    expect(ok).toBe(true);
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].table).toBe("community_issue_reports");
    expect(insertCalls[0].payload).toEqual({
      issue_id: ISSUE_ID,
      reason: "duplicate",
    });
  });

  it("denúncia suja NÃO grava (motivo fora do conjunto, id inválido)", async () => {
    for (const payload of [
      { issue_id: ISSUE_ID, reason: "motivo-inventado" },
      { issue_id: ISSUE_ID, reason: "" },
      { issue_id: "nao-e-uuid", reason: "spam" },
      { issue_id: "", reason: "spam" },
    ]) {
      const ok = await communityIssueService.reportIssue(payload as never);
      expect(ok).toBe(false);
    }
    expect(insertCalls).toHaveLength(0);
  });
});

describe("fiação — o serviço julga pelos puros", () => {
  const serviceSource = readFileSync(
    "src/core/community-issues/services/CommunityIssueService.ts",
    "utf8",
  );

  it("reportIssue passa pelo portão antes do insert", () => {
    expect(serviceSource).toContain("assertValidIssueReportId");
    expect(serviceSource).toContain("assertValidIssueReportReason");
  });
});
