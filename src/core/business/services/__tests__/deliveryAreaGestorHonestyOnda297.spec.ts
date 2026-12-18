import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from, rpc: mocks.rpc },
}));

import { DeliveryAreaService } from "../GastronomyDeliveryAreaService";

/** Builder encadeavel/thenable que simula o teto de 1000 do PostgREST. */
function pagedBuilder(rows: Array<Record<string, unknown>>, failOnPage = -1) {
  const orders: string[] = [];
  let page = 0;
  const builder: Record<string, unknown> = {};
  builder.select = () => builder;
  builder.eq = () => builder;
  builder.order = (column: string) => {
    orders.push(column);
    return builder;
  };
  builder.range = (from: number, to: number) => {
    const current = page++;
    if (current === failOnPage) {
      return Promise.resolve({ data: null, error: { message: "falha pagina" } });
    }
    return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
  };
  return { builder, orders };
}

const area = (i: number) => ({ id: `area-${String(i).padStart(5, "0")}`, display_order: 0 });
const hood = (i: number) => ({
  id: `hood-${String(i).padStart(5, "0")}`,
  neighborhood_name: "Centro",
});

beforeEach(() => vi.clearAllMocks());

describe("DeliveryAreaService gestor honesto (onda 297)", () => {
  it("listAreas pagina alem do teto de 1000 com ordem total", async () => {
    const { builder, orders } = pagedBuilder(Array.from({ length: 1500 }, (_, i) => area(i)));
    mocks.from.mockReturnValue(builder);
    const result = await DeliveryAreaService.listAreas("biz-1");
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1500);
    expect(new Set(result.data?.map((a) => a.id)).size).toBe(1500);
    expect(orders).toContain("id");
  });

  it("listNeighborhoods pagina alem do teto e erro na 2a pagina nao vira parcial", async () => {
    const ok = pagedBuilder(Array.from({ length: 1001 }, (_, i) => hood(i)));
    mocks.from.mockReturnValue(ok.builder);
    const listed = await DeliveryAreaService.listNeighborhoods("area-1");
    expect(listed.data).toHaveLength(1001);
    expect(ok.orders).toContain("id");

    const failing = pagedBuilder(Array.from({ length: 1500 }, (_, i) => hood(i)), 1);
    mocks.from.mockReturnValue(failing.builder);
    const failed = await DeliveryAreaService.listNeighborhoods("area-1");
    expect(failed).toEqual({ data: null, error: "falha pagina" });
  });

  it("RPC sem linha e erro, nunca sucesso com data undefined", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    const summary = await DeliveryAreaService.getSummary("biz-1");
    expect(summary.data).toBeNull();
    expect(summary.error).toBeTruthy();

    mocks.rpc.mockResolvedValue({ data: null, error: null });
    const eligibility = await DeliveryAreaService.checkEligibility(
      "biz-1", "Centro", "Salvador", "BA", 50,
    );
    expect(eligibility.data).toBeNull();
    expect(eligibility.error).toBeTruthy();
  });

  it("RPC com linha segue devolvendo o resultado", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ total_areas: 2, total_neighborhoods: 5, active_areas: 2 }],
      error: null,
    });
    const summary = await DeliveryAreaService.getSummary("biz-1");
    expect(summary.error).toBeNull();
    expect(summary.data?.total_areas).toBe(2);
  });

  it("bulk vazio nao declara sucesso e bulk sem confirmacao total e erro", async () => {
    const empty = await DeliveryAreaService.addNeighborhoodsBulk("area-1", []);
    expect(empty.data).toBeNull();
    expect(empty.error).toBeTruthy();
    expect(mocks.from).not.toHaveBeenCalled();

    const insertBuilder = {
      insert: () => ({ select: () => Promise.resolve({ data: [{ id: "h1" }], error: null }) }),
    };
    mocks.from.mockReturnValue(insertBuilder);
    const partial = await DeliveryAreaService.addNeighborhoodsBulk("area-1", [
      { neighborhood_name: "Centro", city: "Salvador", state: "BA" },
      { neighborhood_name: "Barra", city: "Salvador", state: "BA" },
    ]);
    expect(partial.data).toBeNull();
    expect(partial.error).toBeTruthy();
  });

  it("bulk confirmado grava e reorder vazio/duplicado nao declara sucesso", async () => {
    const insertBuilder = {
      insert: () => ({
        select: () => Promise.resolve({ data: [{ id: "h1" }, { id: "h2" }], error: null }),
      }),
    };
    mocks.from.mockReturnValue(insertBuilder);
    const bulk = await DeliveryAreaService.addNeighborhoodsBulk("area-1", [
      { neighborhood_name: "Centro", city: "Salvador", state: "BA" },
      { neighborhood_name: "Barra", city: "Salvador", state: "BA" },
    ]);
    expect(bulk).toEqual({ data: true, error: null });

    expect((await DeliveryAreaService.reorderAreas("biz-1", [])).error).toBeTruthy();
    expect(
      (await DeliveryAreaService.reorderAreas("biz-1", ["a1", "a1"])).error,
    ).toBeTruthy();
  });
});
