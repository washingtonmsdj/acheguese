import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown, count: 0 as number | null },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "delete", "eq", "in", "or", "order", "limit", "insert", "gt", "range"])
        b[m] = vi.fn(() => b);
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
    rpc: vi.fn(async () => state.result),
  },
}));
vi.mock("@/core/community/alerts", () => ({
  communityAlertService: {
    removeAlert: vi.fn(async () => true),
    clearUnderReview: vi.fn(async () => true),
    endAlert: vi.fn(async () => true),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminCommunityAlertsService } from "../AdminCommunityAlertsService";

describe("AdminCommunityAlertsService honesto (onda 285)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null, count: 0 };
  });

  it("erro de leitura nao vira vazio/zero (stats, lista, revisao, termos, analytics)", async () => {
    state.result = { data: null, error: { message: "boom" }, count: null };
    await expect(adminCommunityAlertsService.getStats()).rejects.toBeTruthy();
    await expect(adminCommunityAlertsService.getAllAlerts()).rejects.toBeTruthy();
    await expect(adminCommunityAlertsService.getAlertsUnderReview()).rejects.toBeTruthy();
    await expect(adminCommunityAlertsService.getAlertReports("a1")).rejects.toBeTruthy();
    await expect(adminCommunityAlertsService.getAuditLog("a1")).rejects.toBeTruthy();
    await expect(adminCommunityAlertsService.getBlockedTerms()).rejects.toBeTruthy();
    await expect(adminCommunityAlertsService.getTopReportedAlerts()).rejects.toBeTruthy();
    await expect(adminCommunityAlertsService.getStatsByCategory()).rejects.toBeTruthy();
  });

  it("vazio real continua vazio/zero", async () => {
    await expect(adminCommunityAlertsService.getBlockedTerms()).resolves.toEqual([]);
    await expect(adminCommunityAlertsService.getAlertsUnderReview()).resolves.toEqual([]);
    const page = await adminCommunityAlertsService.getAllAlerts();
    expect(page).toMatchObject({ data: [], total: 0 });
    state.result = {
      data: {
        total: 0,
        active: 0,
        ended: 0,
        expired: 0,
        removed: 0,
        under_review: 0,
        total_reports: 0,
        categories: {},
      },
      error: null,
      count: null,
    };
    const stats = await adminCommunityAlertsService.getStats();
    expect(stats.total).toBe(0);
  });

  it("termo bloqueado: mutacao sem linha afetada ou com erro devolve false", async () => {
    await expect(adminCommunityAlertsService.addBlockedTerm("x")).resolves.toBe(false);
    await expect(adminCommunityAlertsService.removeBlockedTerm("t1")).resolves.toBe(false);
    await expect(adminCommunityAlertsService.toggleBlockedTerm("t1", false)).resolves.toBe(false);
    state.result = { data: null, error: { message: "rls" }, count: null };
    await expect(adminCommunityAlertsService.addBlockedTerm("x")).resolves.toBe(false);
    await expect(adminCommunityAlertsService.removeBlockedTerm("t1")).resolves.toBe(false);
    await expect(adminCommunityAlertsService.toggleBlockedTerm("t1", true)).resolves.toBe(false);
  });

  it("termo bloqueado: mutacao com linha afetada devolve true", async () => {
    state.result = {
      data: [{ id: "t1", term: "x", is_active: true }],
      error: null,
      count: 1,
    };
    await expect(adminCommunityAlertsService.addBlockedTerm("x")).resolves.toBe(true);
    state.result = { data: [{ id: "t1" }], error: null, count: 1 };
    await expect(adminCommunityAlertsService.removeBlockedTerm("t1")).resolves.toBe(true);
    state.result = {
      data: [{ id: "t1", is_active: false }],
      error: null,
      count: 1,
    };
    await expect(adminCommunityAlertsService.toggleBlockedTerm("t1", false)).resolves.toBe(true);
  });
});
