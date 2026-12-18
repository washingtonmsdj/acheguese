import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown, count: 0 as number | null },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "or", "order", "limit", "gt", "range"])
        b[m] = vi.fn(() => b);
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
    rpc: vi.fn(async () => state.result),
  },
}));
vi.mock("@/core/community-issues/services/CommunityIssueService", () => ({
  communityIssueService: {
    updateStatus: vi.fn(async () => true),
    updatePriority: vi.fn(async () => true),
    removeIssue: vi.fn(async () => true),
    clearUnderReview: vi.fn(async () => true),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminCommunityIssuesService } from "../AdminCommunityIssuesService";

describe("AdminCommunityIssuesService honesto (onda 288)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null, count: 0 };
  });

  it("erro de leitura nao vira vazio/zero (stats, lista, fila, reports, analytics)", async () => {
    state.result = { data: null, error: { message: "boom" }, count: null };
    await expect(adminCommunityIssuesService.getStats()).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getAllIssues()).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getIssuesUnderReview()).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getIssueReports("i1")).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getAuditLog("i1")).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getTopSupportedIssues()).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getTopReportedIssues()).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getStatsByCategory()).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getStatsByStatus()).rejects.toBeTruthy();
    await expect(adminCommunityIssuesService.getResolutionRate()).rejects.toBeTruthy();
  });

  it("vazio real continua vazio/zero", async () => {
    await expect(adminCommunityIssuesService.getIssuesUnderReview()).resolves.toEqual([]);
    await expect(adminCommunityIssuesService.getIssueReports("i1")).resolves.toEqual([]);
    const page = await adminCommunityIssuesService.getAllIssues();
    expect(page).toMatchObject({ data: [], total: 0 });
    const stats = await adminCommunityIssuesService.getStats();
    expect(stats.total).toBe(0);
  });
});
