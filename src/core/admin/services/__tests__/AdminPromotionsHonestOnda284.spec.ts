import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "delete", "eq", "or", "order", "limit", "insert", "not", "gte", "lte", "gt", "lt", "range"])
        b[m] = vi.fn(() => b);
      b.single = vi.fn(async () => state.result);
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
    rpc: vi.fn(async () => state.result),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminPromotionsService } from "../AdminPromotionsService";

describe("AdminPromotionsService honesto (onda 284)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
  });

  it("erro de leitura nao vira lista vazia (expirando/top)", async () => {
    state.result = { data: null, error: { message: "boom" } };
    await expect(adminPromotionsService.getExpiringPromotions(7)).rejects.toBeTruthy();
    await expect(adminPromotionsService.getTopPromotions(10)).rejects.toBeTruthy();
  });

  it("vazio real continua vazio", async () => {
    await expect(adminPromotionsService.getExpiringPromotions(7)).resolves.toEqual([]);
    await expect(adminPromotionsService.getTopPromotions(10)).resolves.toEqual([]);
  });

  it("mutacao sem linha afetada ou com erro devolve false, nunca sucesso", async () => {
    await expect(adminPromotionsService.toggleActive("p1", true)).resolves.toBe(false);
    await expect(adminPromotionsService.deletePromotion("p1")).resolves.toBe(false);
    await expect(
      adminPromotionsService.updatePromotion("p1", { title: "X" } as never),
    ).resolves.toBe(false);
    state.result = { data: null, error: { message: "rls" } };
    await expect(adminPromotionsService.toggleActive("p1", true)).resolves.toBe(false);
    await expect(adminPromotionsService.deletePromotion("p1")).resolves.toBe(false);
  });

  it("mutacao com linha afetada devolve true", async () => {
    state.result = { data: [{ id: "p1" }], error: null };
    await expect(adminPromotionsService.toggleActive("p1", false)).resolves.toBe(true);
    await expect(adminPromotionsService.deletePromotion("p1")).resolves.toBe(true);
  });
});
