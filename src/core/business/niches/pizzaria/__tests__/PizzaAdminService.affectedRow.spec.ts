import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as unknown,
  single: { data: null as unknown, error: null as unknown },
  eqCalls: [] as Array<[string, unknown]>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "insert", "upsert", "order"])
        b[m] = vi.fn(() => b);
      b.eq = vi.fn((col: string, val: unknown) => {
        state.eqCalls.push([col, val]);
        return b;
      });
      b.single = vi.fn(async () => state.single);
      b.maybeSingle = vi.fn(async () => state.single);
      b.then = (r: (v: { data: unknown; error: null }) => unknown) =>
        Promise.resolve({ data: state.rows, error: null }).then(r);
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

describe("PizzaAdminService — linha afetada", () => {
  beforeEach(() => {
    state.rows = [];
    state.single = { data: null, error: null };
    state.eqCalls = [];
  });

  it("setAvailability com 0 linhas (RLS/id errado) lanca erro, nao sucesso falso", async () => {
    await expect(
      PizzaAdminService.setAvailability("pizza_flavors", "f1", false, "biz1", "user1"),
    ).rejects.toThrow(/nao encontrado ou sem permissao/);
  });

  it("setAvailability com linha afetada resolve", async () => {
    state.rows = [{ id: "f1" }];
    await expect(
      PizzaAdminService.setAvailability("pizza_flavors", "f1", false, "biz1", "user1"),
    ).resolves.toBeUndefined();
  });

  it("upsert com id de outro negocio: filtra por business_id e 0 linhas vira erro claro", async () => {
    await expect(
      PizzaAdminService.upsertFlavor(
        "biz1",
        { id: "f-outro", name: "X", base_price: 10 },
        "user1",
      ),
    ).rejects.toThrow(/nao encontrado ou sem permissao/);
    expect(state.eqCalls).toContainEqual(["id", "f-outro"]);
    expect(state.eqCalls).toContainEqual(["business_id", "biz1"]);
  });

  it("upsert com id proprio devolve a linha atualizada", async () => {
    state.single = { data: { id: "f1", name: "Calabresa" }, error: null };
    await expect(
      PizzaAdminService.upsertFlavor("biz1", { id: "f1", name: "Calabresa", base_price: 50 }, "user1"),
    ).resolves.toMatchObject({ id: "f1" });
  });
});
