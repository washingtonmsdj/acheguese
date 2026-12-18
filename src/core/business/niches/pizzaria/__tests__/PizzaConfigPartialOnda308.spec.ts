import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  existing: null as unknown,
  readError: null as unknown,
  upsertPayload: null as Record<string, unknown> | null,
  upsertCalls: 0,
  singleData: undefined as unknown,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) b[m] = vi.fn(() => b);
      b.upsert = vi.fn((payload: Record<string, unknown>) => {
        state.upsertCalls += 1;
        state.upsertPayload = payload;
        return b;
      });
      b.maybeSingle = vi.fn(async () => ({
        data: state.existing,
        error: state.readError,
      }));
      b.single = vi.fn(async () => ({
        data: state.singleData === undefined ? state.upsertPayload : state.singleData,
        error: null,
      }));
      return b;
    }),
  },
}));

vi.mock("@/core/business/services/BusinessOwnershipService", () => ({
  BusinessOwnershipService: { requireOwnership: vi.fn(async () => undefined) },
}));

vi.mock("../../../services/resolveGastronomyBusinessId", () => ({
  resolveGastronomyBusinessId: vi.fn(async (id: string) => id),
}));

import { PizzaAdminService } from "../PizzaAdminService";

describe("PizzaAdminService.upsertConfig parcial (onda 308A)", () => {
  beforeEach(() => {
    state.existing = null;
    state.readError = null;
    state.upsertPayload = null;
    state.upsertCalls = 0;
    state.singleData = undefined;
  });

  it("campo omitido preserva o gravado: nao reativa nem religa combinacoes", async () => {
    state.existing = {
      id: "cfg1",
      business_id: "biz1",
      default_price_rule: "average_price",
      allow_half_half: true,
      allow_three_flavors: false,
      allow_four_flavors: false,
      is_active: false,
    };
    await PizzaAdminService.upsertConfig(
      "biz1",
      { default_price_rule: "weighted_average" },
      "user1",
    );
    expect(state.upsertPayload).toMatchObject({
      default_price_rule: "weighted_average",
      allow_half_half: true,
      allow_three_flavors: false,
      allow_four_flavors: false,
      is_active: false,
    });
  });

  it("sem config existente, padroes de cadastro novo valem", async () => {
    await PizzaAdminService.upsertConfig("biz1", { allow_half_half: false }, "user1");
    expect(state.upsertPayload).toMatchObject({
      default_price_rule: "highest_price",
      allow_half_half: false,
      allow_three_flavors: true,
      allow_four_flavors: true,
      is_active: true,
    });
  });

  it("false explicito vence o gravado (nao e tratado como omitido)", async () => {
    state.existing = {
      default_price_rule: "highest_price",
      allow_half_half: true,
      allow_three_flavors: true,
      allow_four_flavors: true,
      is_active: true,
    };
    await PizzaAdminService.upsertConfig("biz1", { is_active: false }, "user1");
    expect(state.upsertPayload).toMatchObject({ is_active: false });
  });

  it("erro ao ler config atual: lanca e nao grava por cima", async () => {
    state.readError = new Error("leitura falhou");
    await expect(
      PizzaAdminService.upsertConfig("biz1", { allow_half_half: false }, "user1"),
    ).rejects.toThrow("leitura falhou");
    expect(state.upsertCalls).toBe(0);
  });

  it("resposta vazia sem erro nao vira sucesso falso", async () => {
    state.singleData = null;
    await expect(
      PizzaAdminService.upsertConfig("biz1", { allow_half_half: false }, "user1"),
    ).rejects.toThrow(/nao foi confirmada/);
  });
});
