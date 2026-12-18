import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 289A admin-painel (promocoes): mutacao sem linha afetada
// devolvia true (sucesso falso no toast), getExpiring/getTop
// engoliam erro como [] (erro = vazio), stats contava agendada
// como ativa e somava percentual x usos como reais (metrica
// inventada: 10% x 5 = "R$ 50").

const mocks = vi.hoisted(() => {
  const queue: Array<{ data: unknown; error: unknown; count?: number }> = [];
  const calls: Array<[string, ...unknown[]]> = [];
  const from = vi.fn(() => {
    const payload = queue.shift() ?? { data: [], error: null };
    const builder: Record<string, unknown> = {};
    for (const m of ["select", "insert", "update", "delete", "eq", "or", "lt", "gt", "gte", "lte", "not", "order", "range", "limit"]) {
      builder[m] = vi.fn((...args: unknown[]) => {
        calls.push([m, ...args]);
        return builder;
      });
    }
    builder.single = vi.fn(async () => payload);
    builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(payload).then(resolve);
    return builder;
  });
  return { queue, calls, from };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from, rpc: vi.fn(async () => ({ data: null, error: null })) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminPromotionsService } from "../AdminPromotionsService";

const row = {
  id: "p1", business_id: null, code: "X10", title: "X", description: null,
  type: "fixed" as const, discount_value: 10, min_purchase: null, max_discount: null,
  usage_limit: null, usage_count: 2, starts_at: "2020-01-01T00:00:00.000Z",
  expires_at: null, is_active: true,
  created_at: "2020-01-01T00:00:00.000Z", updated_at: "2020-01-01T00:00:00.000Z",
};

beforeEach(() => {
  mocks.queue.length = 0;
  mocks.calls.length = 0;
  mocks.from.mockClear();
});

describe("AdminPromotionsService honesto (onda 289)", () => {
  it("toggle/delete/update sem linha afetada devolvem false; com linha, true", async () => {
    mocks.queue.push({ data: [], error: null }, { data: [], error: null }, { data: [], error: null });
    await expect(adminPromotionsService.toggleActive("p1", false)).resolves.toBe(false);
    await expect(adminPromotionsService.deletePromotion("p1")).resolves.toBe(false);
    await expect(adminPromotionsService.updatePromotion("p1", { title: "Y" })).resolves.toBe(false);

    mocks.queue.push({ data: [{ id: "p1" }], error: null }, { data: [{ id: "p1" }], error: null });
    await expect(adminPromotionsService.toggleActive("p1", true)).resolves.toBe(true);
    await expect(adminPromotionsService.deletePromotion("p1")).resolves.toBe(true);
  });

  it("getExpiring/getTop propagam erro em vez de []", async () => {
    mocks.queue.push({ data: null, error: { message: "boom" } });
    await expect(adminPromotionsService.getExpiringPromotions()).rejects.toBeTruthy();
    mocks.queue.push({ data: null, error: { message: "boom" } });
    await expect(adminPromotionsService.getTopPromotions()).rejects.toBeTruthy();
  });

  it("stats: agendada nao e ativa, inativa futura nao e agendada, percentual nao vira reais", async () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    mocks.queue.push({
      data: [
        row, // fixa ativa: 10 x 2 usos = 20
        { ...row, id: "p2", type: "percentage", discount_value: 10, usage_count: 5 },
        { ...row, id: "p3", starts_at: future, usage_count: 0 },
        { ...row, id: "p4", starts_at: future, is_active: false, usage_count: 0 },
        { ...row, id: "p5", type: "freebie", discount_value: 30, usage_count: 3 },
      ],
      error: null,
    });
    const stats = await adminPromotionsService.getStats();
    expect(stats.active).toBe(3);
    expect(stats.scheduled).toBe(1);
    expect(stats.totalDiscountValue).toBe(20);
  });

  it("filtro active exclui agendada e scheduled exige is_active", async () => {
    mocks.queue.push({ data: [], error: null, count: 0 });
    await adminPromotionsService.getAllPromotions({ status: "active" });
    expect(mocks.calls.some(([m, col]) => m === "lte" && col === "starts_at")).toBe(true);

    mocks.calls.length = 0;
    mocks.queue.push({ data: [], error: null, count: 0 });
    await adminPromotionsService.getAllPromotions({ status: "scheduled" });
    expect(mocks.calls).toContainEqual(["eq", "is_active", true]);
    expect(mocks.calls.some(([m, col]) => m === "gt" && col === "starts_at")).toBe(true);
  });
});
