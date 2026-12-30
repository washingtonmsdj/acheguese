import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
  calls: [] as Array<{ table?: string; method: string; args: unknown[] }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn((table: string) => {
      state.calls.push({ table, method: "from", args: [table] });
      const b: Record<string, unknown> = {};
      for (const m of ["select", "insert", "update", "delete", "eq"]) {
        b[m] = vi.fn((...args: unknown[]) => {
          state.calls.push({ method: m, args });
          return b;
        });
      }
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

const ack = (data: unknown, error: unknown = null) => {
  state.result = { data, error };
};
const callsOf = (method: string) =>
  state.calls.filter((c) => c.method === method).map((c) => c.args);

describe("onda 321A — termos bloqueados de alertas: ack exato do alvo", () => {
  beforeEach(() => {
    state.calls = [];
    ack(null);
  });

  it("adicionar: sucesso só com 1 linha do termo normalizado e ativo", async () => {
    ack([{ id: "t9", term: "spam", is_active: true }]);
    await expect(adminCommunityAlertsService.addBlockedTerm(" Spam ")).resolves.toBe(true);
    expect(callsOf("from")).toEqual([["alert_blocked_terms"]]);
    expect(callsOf("insert")).toEqual([[{ term: "spam", is_active: true }]]);
    expect(callsOf("select")).toEqual([["id, term, is_active"]]);
  });

  it.each([
    ["outro termo", [{ id: "t9", term: "outro", is_active: true }]],
    ["termo inativo", [{ id: "t9", term: "spam", is_active: false }]],
    ["sem id", [{ term: "spam", is_active: true }]],
    [
      "várias linhas",
      [
        { id: "t9", term: "spam", is_active: true },
        { id: "t10", term: "spam", is_active: true },
      ],
    ],
    ["vazio", []],
    ["nulo", null],
    ["não-array", { id: "t9", term: "spam", is_active: true }],
  ])("adicionar: ack %s não é sucesso", async (_label, data) => {
    ack(data);
    await expect(adminCommunityAlertsService.addBlockedTerm("spam")).resolves.toBe(false);
  });

  it("adicionar: erro do banco com ack válido não é sucesso", async () => {
    ack([{ id: "t9", term: "spam", is_active: true }], { message: "boom" });
    await expect(adminCommunityAlertsService.addBlockedTerm("spam")).resolves.toBe(false);
  });

  it("remover: sucesso só com exatamente o id comandado", async () => {
    ack([{ id: "t1" }]);
    await expect(adminCommunityAlertsService.removeBlockedTerm("t1")).resolves.toBe(true);
    expect(callsOf("delete")).toEqual([[]]);
    expect(callsOf("eq")).toEqual([["id", "t1"]]);
    expect(callsOf("select")).toEqual([["id"]]);
  });

  it.each([
    ["outro id", [{ id: "t2" }]],
    ["várias linhas", [{ id: "t1" }, { id: "t2" }]],
    ["vazio", []],
    ["nulo", null],
  ])("remover: ack %s não é sucesso", async (_label, data) => {
    ack(data);
    await expect(adminCommunityAlertsService.removeBlockedTerm("t1")).resolves.toBe(false);
  });

  it("remover: erro do banco com ack válido não é sucesso", async () => {
    ack([{ id: "t1" }], { message: "boom" });
    await expect(adminCommunityAlertsService.removeBlockedTerm("t1")).resolves.toBe(false);
  });

  it("alternar: sucesso só com id e estado comandados", async () => {
    ack([{ id: "t1", is_active: false }]);
    await expect(adminCommunityAlertsService.toggleBlockedTerm("t1", false)).resolves.toBe(true);
    expect(callsOf("eq")).toEqual([["id", "t1"]]);
    expect(callsOf("select")).toEqual([["id, is_active"]]);
    const [patch] = callsOf("update")[0] as [Record<string, unknown>];
    expect(patch.is_active).toBe(false);
    expect(typeof patch.updated_at).toBe("string");
  });

  it.each([
    ["estado oposto", [{ id: "t1", is_active: true }]],
    ["outro id", [{ id: "t2", is_active: false }]],
    ["várias linhas", [{ id: "t1", is_active: false }, { id: "t2", is_active: false }]],
    ["vazio", []],
    ["nulo", null],
  ])("alternar: ack %s não é sucesso", async (_label, data) => {
    ack(data);
    await expect(adminCommunityAlertsService.toggleBlockedTerm("t1", false)).resolves.toBe(false);
  });

  it("alternar: erro do banco com ack válido não é sucesso", async () => {
    ack([{ id: "t1", is_active: false }], { message: "boom" });
    await expect(adminCommunityAlertsService.toggleBlockedTerm("t1", false)).resolves.toBe(false);
  });

  it("tela: mutação que devolve false vira erro, não toast de sucesso", () => {
    const page = readFileSync(
      "src/modules/admin/pages/AdminCommunityAlerts.tsx",
      "utf8",
    );
    // As 6 mutações booleanas (alerta + termos) passam pelo guard que lança em false.
    expect(page.match(/ensureOk\(/g)?.length).toBeGreaterThanOrEqual(6);
    expect(page).toMatch(/if \(result !== true\) throw/);
  });
});
