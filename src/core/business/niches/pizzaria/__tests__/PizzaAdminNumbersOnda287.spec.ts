import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  fromCalls: 0,
  single: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      state.fromCalls += 1;
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "insert", "upsert", "order", "eq"])
        b[m] = vi.fn(() => b);
      b.single = vi.fn(async () => state.single);
      b.maybeSingle = vi.fn(async () => state.single);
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
import {
  parsePizzaIntegerInput,
  parsePizzaMoneyInput,
  parsePizzaOptionalIntegerInput,
  validatePizzaDoughNumbers,
  validatePizzaEdgeNumbers,
  validatePizzaFlavorNumbers,
  validatePizzaSizeNumbers,
} from "../pizzaAdminNumbers";

describe("Onda 287A — gestor pizzaria: preço inválido não vira grátis", () => {
  beforeEach(() => {
    state.fromCalls = 0;
    state.single = { data: { id: "row-1" }, error: null };
  });

  it("campo de dinheiro: vazio/inválido/negativo/>2 casas é ausência, zero digitado é zero", () => {
    expect(parsePizzaMoneyInput("")).toBeNull();
    expect(parsePizzaMoneyInput("   ")).toBeNull();
    expect(parsePizzaMoneyInput("abc")).toBeNull();
    expect(parsePizzaMoneyInput("-5")).toBeNull();
    expect(parsePizzaMoneyInput("49.999")).toBeNull();
    expect(parsePizzaMoneyInput("0")).toBe(0);
    expect(parsePizzaMoneyInput("49.90")).toBe(49.9);
  });

  it("inteiros do tamanho: vazio não vira 1, fracionário/fora da faixa recusa, opcional vazio limpa", () => {
    expect(parsePizzaIntegerInput("", 1, 4)).toBeNull();
    expect(parsePizzaIntegerInput("0", 1, 4)).toBeNull();
    expect(parsePizzaIntegerInput("5", 1, 4)).toBeNull();
    expect(parsePizzaIntegerInput("2.5", 1, 4)).toBeNull();
    expect(parsePizzaIntegerInput("3", 1, 4)).toBe(3);
    expect(parsePizzaOptionalIntegerInput("", 1, 24)).toBeNull();
    expect(parsePizzaOptionalIntegerInput("abc", 1, 24)).toBeUndefined();
    expect(parsePizzaOptionalIntegerInput("25", 1, 24)).toBeUndefined();
    expect(parsePizzaOptionalIntegerInput("8", 1, 24)).toBe(8);
    expect(parsePizzaOptionalIntegerInput("9", 10, 80)).toBeUndefined();
    expect(parsePizzaOptionalIntegerInput("35", 10, 80)).toBe(35);
  });

  it("juiz do tamanho julga preço, sabores, fatias e diâmetro; zero provado passa", () => {
    const valid = { base_price: 0, max_flavors: 2, slices: 8, diameter_cm: 35 };
    expect(validatePizzaSizeNumbers(valid)).toBeNull();
    expect(validatePizzaSizeNumbers({ ...valid, slices: null, diameter_cm: null })).toBeNull();
    expect(validatePizzaSizeNumbers({ ...valid, base_price: Number.NaN })).toMatch(/preço base/);
    expect(validatePizzaSizeNumbers({ ...valid, base_price: -1 })).toMatch(/preço base/);
    expect(validatePizzaSizeNumbers({ ...valid, base_price: 10.005 })).toMatch(/preço base/);
    expect(validatePizzaSizeNumbers({ ...valid, max_flavors: 0 })).toMatch(/sabores/);
    expect(validatePizzaSizeNumbers({ ...valid, max_flavors: 2.5 })).toMatch(/sabores/);
    expect(validatePizzaSizeNumbers({ ...valid, slices: 0 })).toMatch(/fatias/);
    expect(validatePizzaSizeNumbers({ ...valid, diameter_cm: 100 })).toMatch(/diâmetro/);
  });

  it("juízes de sabor/borda/massa recusam NaN e negativo (massa tem CHECK >= 0)", () => {
    expect(validatePizzaFlavorNumbers({ base_price: 0 })).toBeNull();
    expect(validatePizzaFlavorNumbers({ base_price: Number.NaN })).toMatch(/sabor/);
    expect(validatePizzaEdgeNumbers({ price: 0 })).toBeNull();
    expect(validatePizzaEdgeNumbers({ price: -2 })).toMatch(/borda/);
    expect(validatePizzaDoughNumbers({ price_adjustment: 0 })).toBeNull();
    expect(validatePizzaDoughNumbers({ price_adjustment: -2 })).toMatch(/massa/);
    expect(validatePizzaDoughNumbers({ price_adjustment: Number.POSITIVE_INFINITY })).toMatch(/massa/);
  });

  it("service recusa antes de ir ao banco; zero explícito grava", async () => {
    await expect(
      PizzaAdminService.upsertFlavor("biz1", { name: "X", base_price: Number.NaN }, "user1"),
    ).rejects.toThrow(/preço base do sabor/);
    await expect(
      PizzaAdminService.upsertSize(
        "biz1",
        { name: "Grande", slug: "grande", base_price: 50, max_flavors: 9 },
        "user1",
      ),
    ).rejects.toThrow(/máximo de sabores/);
    await expect(
      PizzaAdminService.upsertEdge("biz1", { name: "Catupiry", price: -1 }, "user1"),
    ).rejects.toThrow(/preço da borda/);
    await expect(
      PizzaAdminService.upsertDough("biz1", { name: "Integral", price_adjustment: Number.NaN }, "user1"),
    ).rejects.toThrow(/ajuste de preço da massa/);
    expect(state.fromCalls).toBe(0);

    await expect(
      PizzaAdminService.upsertEdge("biz1", { name: "Grátis", price: 0 }, "user1"),
    ).resolves.toMatchObject({ id: "row-1" });
    expect(state.fromCalls).toBeGreaterThan(0);
  });
});
