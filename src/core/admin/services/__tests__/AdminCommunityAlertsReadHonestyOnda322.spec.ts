import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 322A: leituras de alertas comunitarios nao podem virar fila limpa.
// Erro/payload malformado/linha fora do filtro comandado => rejeita.

const state = vi.hoisted(() => ({
  queue: [] as Array<{ data: unknown; error: unknown; count?: unknown }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "insert", "update", "delete", "eq", "in", "or", "order", "range", "gt", "limit"])
        b[m] = vi.fn(() => b);
      b.then = (resolve: (v: unknown) => unknown) =>
        Promise.resolve(state.queue.shift() ?? { data: [], error: null }).then(resolve);
      return b;
    }),
    rpc: vi.fn(async () => state.queue.shift() ?? { data: null, error: null }),
  },
}));
vi.mock("@/core/community/alerts", () => ({
  communityAlertService: { removeAlert: vi.fn(), clearUnderReview: vi.fn(), endAlert: vi.fn() },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminCommunityAlertsService } from "../AdminCommunityAlertsService";

const err = { message: "boom" };
const alertRow = (over: Record<string, unknown> = {}) => ({
  id: "a1", profile_id: "p1", type: "assalto_em_andamento", status: "ativo",
  location_id: "l1", latitude: null, longitude: null, neighborhood_display: "Centro",
  city: "Salvador", description: "x", report_count: 2, under_review: true,
  created_at: "2026-12-18T00:00:00Z", updated_at: "2026-12-18T00:00:00Z",
  removed_at: null, removal_reason: null, author_profile: null, ...over,
});
const stats = {
  total: 3, active: 1, ended: 1, expired: 1, removed: 0,
  under_review: 1, total_reports: 5, categories: { assalto_em_andamento: 3 },
};

beforeEach(() => { state.queue = []; });

describe("getStats/getStatsByCategory", () => {
  it("valido passa", async () => {
    state.queue = [{ data: stats, error: null }];
    await expect(adminCommunityAlertsService.getStats()).resolves.toMatchObject({ total: 3, underReview: 1 });
    state.queue = [{ data: stats, error: null }];
    await expect(adminCommunityAlertsService.getStatsByCategory()).resolves.toEqual({ assalto_em_andamento: 3 });
  });
  it.each([
    ["erro", { data: null, error: err }],
    ["null", { data: null, error: null }],
    ["array", { data: [], error: null }],
    ["contador ausente", { data: { ...stats, active: undefined }, error: null }],
    ["contador string", { data: { ...stats, total: "3" }, error: null }],
    ["contador negativo", { data: { ...stats, removed: -1 }, error: null }],
    ["under_review > active", { data: { ...stats, under_review: 2 }, error: null }],
  ])("getStats rejeita %s", async (_n, payload) => {
    state.queue = [payload];
    await expect(adminCommunityAlertsService.getStats()).rejects.toThrow();
  });
  it.each([
    ["erro", { data: null, error: err }],
    ["null", { data: null, error: null }],
    ["categories ausente", { data: { ...stats, categories: undefined }, error: null }],
    ["categoria desconhecida", { data: { ...stats, categories: { lixo: 1 } }, error: null }],
    ["valor string", { data: { ...stats, categories: { assalto_em_andamento: "3" } }, error: null }],
  ])("getStatsByCategory rejeita %s", async (_n, payload) => {
    state.queue = [payload];
    await expect(adminCommunityAlertsService.getStatsByCategory()).rejects.toThrow();
  });
});

describe("getAllAlerts", () => {
  it("valido passa com reports do alvo", async () => {
    state.queue = [
      { data: [alertRow()], error: null, count: 1 },
      { data: [{ id: "r1", alert_id: "a1", reason: "spam", created_at: "2026-12-18T00:00:00Z", reporter_profile: null }], error: null },
    ];
    const page = await adminCommunityAlertsService.getAllAlerts({ status: "ativo", underReview: true });
    expect(page.total).toBe(1);
    expect(page.data[0].reports).toHaveLength(1);
  });
  it("vazio provado passa", async () => {
    state.queue = [{ data: [], error: null, count: 0 }];
    await expect(adminCommunityAlertsService.getAllAlerts()).resolves.toMatchObject({ data: [], total: 0 });
  });
  it.each([
    ["erro", [{ data: null, error: err, count: null }]],
    ["data null", [{ data: null, error: null, count: 0 }]],
    ["count null", [{ data: [], error: null, count: null }]],
    ["count menor que pagina", [{ data: [alertRow()], error: null, count: 0 }]],
    ["status fora do filtro", [{ data: [alertRow({ status: "removido" })], error: null, count: 1 }]],
    ["duplicado", [{ data: [alertRow(), alertRow()], error: null, count: 2 }]],
    ["report_count lixo", [{ data: [alertRow({ report_count: "2" })], error: null, count: 1 }]],
    ["report de outro alerta", [
      { data: [alertRow()], error: null, count: 1 },
      { data: [{ id: "r9", alert_id: "outro", reason: "spam", created_at: "2026-12-18T00:00:00Z" }], error: null },
    ]],
    ["erro nos reports", [
      { data: [alertRow()], error: null, count: 1 },
      { data: null, error: err },
    ]],
  ])("rejeita %s", async (_n, queue) => {
    state.queue = queue as typeof state.queue;
    await expect(adminCommunityAlertsService.getAllAlerts({ status: "ativo" })).rejects.toThrow();
  });
});

describe("fila sob revisao / top / reports / termos / auditoria", () => {
  it.each([
    ["erro", () => adminCommunityAlertsService.getAlertsUnderReview(), [{ data: null, error: err }]],
    ["null", () => adminCommunityAlertsService.getAlertsUnderReview(), [{ data: null, error: null }]],
    ["nao sob revisao", () => adminCommunityAlertsService.getAlertsUnderReview(), [{ data: [alertRow({ under_review: false })], error: null }]],
    ["status nao ativo", () => adminCommunityAlertsService.getAlertsUnderReview(), [{ data: [alertRow({ status: "encerrado" })], error: null }]],
    ["top erro", () => adminCommunityAlertsService.getTopReportedAlerts(10), [{ data: null, error: err }]],
    ["top sem report", () => adminCommunityAlertsService.getTopReportedAlerts(10), [{ data: [alertRow({ report_count: 0 })], error: null }]],
    ["reports erro", () => adminCommunityAlertsService.getAlertReports("a1"), [{ data: null, error: err }]],
    ["reports de outro alerta", () => adminCommunityAlertsService.getAlertReports("a1"),
      [{ data: [{ id: "r1", alert_id: "outro", reason: "spam", created_at: "2026-12-18T00:00:00Z" }], error: null }]],
    ["termos erro", () => adminCommunityAlertsService.getBlockedTerms(), [{ data: null, error: err }]],
    ["termos null", () => adminCommunityAlertsService.getBlockedTerms(), [{ data: null, error: null }]],
    ["termo malformado", () => adminCommunityAlertsService.getBlockedTerms(),
      [{ data: [{ id: "t1", term: "x", is_active: "true", created_at: "c", updated_at: "u" }], error: null }]],
    ["auditoria erro", () => adminCommunityAlertsService.getAuditLog("a1"), [{ data: null, error: err }]],
    ["auditoria null", () => adminCommunityAlertsService.getAuditLog("a1"), [{ data: null, error: null }]],
    ["auditoria de outro alerta", () => adminCommunityAlertsService.getAuditLog("a1"),
      [{ data: [{ id: "au1", alert_id: "outro", actor_id: "p", action_type: "x", metadata: null, created_at: "c" }], error: null }]],
  ])("rejeita %s", async (_n, call, queue) => {
    state.queue = queue as typeof state.queue;
    await expect((call as () => Promise<unknown>)()).rejects.toThrow();
  });

  it("validos passam", async () => {
    state.queue = [{ data: [alertRow()], error: null }, { data: [], error: null }];
    await expect(adminCommunityAlertsService.getAlertsUnderReview()).resolves.toHaveLength(1);
    state.queue = [{ data: [{ id: "t1", term: "x", is_active: true, created_at: "c", updated_at: "u" }], error: null }];
    await expect(adminCommunityAlertsService.getBlockedTerms()).resolves.toHaveLength(1);
    state.queue = [{ data: [], error: null }];
    await expect(adminCommunityAlertsService.getAuditLog("a1")).resolves.toEqual([]);
  });
});
