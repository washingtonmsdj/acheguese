import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const pages: Array<{ data: Row[] | null; error: unknown }> = [];
const calls: Array<[string, ...unknown[]]> = [];

function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, table, ...args]);
      return chain;
    };
  }
  chain.range = (...args: unknown[]) => {
    calls.push(["range", table, ...args]);
    return Promise.resolve(pages.shift() ?? { data: [], error: null });
  };
  return chain;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => (calls.push(["from", table]), builder(table)) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import { ResidentialLocalityService } from "../ResidentialLocalityService";

const row = (id: string): Row => ({
  id,
  city_location_id: "salvador",
  slug: id,
  name: id,
  status: "active",
  source: "test",
  aliases: [],
  metadata: {},
});

beforeEach(() => {
  pages.length = 0;
  calls.length = 0;
});

describe("ResidentialLocalityService projeção/paginação (Mapa B onda 14)", () => {
  it("projeção explícita sem *, filtros e ordem name+id", async () => {
    pages.push({ data: [row("pituba")], error: null });
    const result = await new ResidentialLocalityService().listActiveByCity("salvador");
    expect(result.map((r) => r.id)).toEqual(["pituba"]);
    const selects = calls.filter((c) => c[0] === "select").map((c) => String(c[2]));
    expect(selects).toEqual(["id,city_location_id,slug,name,status,source,aliases,metadata"]);
    expect(calls).toContainEqual(["eq", "residential_localities", "city_location_id", "salvador"]);
    expect(calls).toContainEqual(["eq", "residential_localities", "status", "active"]);
    expect(calls.filter((c) => c[0] === "order").map((c) => c[2])).toEqual(["name", "id"]);
    expect(calls).toContainEqual(["range", "residential_localities", 0, 999]);
  });

  it("pagina além de 1000 sem truncar", async () => {
    pages.push(
      { data: Array.from({ length: 1000 }, (_, i) => row(`l${i}`)), error: null },
      { data: [row("l1000")], error: null },
    );
    const result = await new ResidentialLocalityService().listActiveByCity("salvador");
    expect(result).toHaveLength(1001);
    expect(result[1000].id).toBe("l1000");
    expect(calls.filter((c) => c[0] === "range").map((c) => [c[2], c[3]])).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("erro de leitura lança (não mascara como vazio); tabela ausente também é erro (onda 328B)", async () => {
    pages.push({ data: null, error: { code: "57014", message: "timeout" } });
    await expect(
      new ResidentialLocalityService().listActiveByCity("salvador"),
    ).rejects.toThrow("Failed to load residential localities: timeout");

    pages.push({ data: null, error: { code: "PGRST205", message: "missing" } });
    await expect(
      new ResidentialLocalityService().listActiveByCity("salvador"),
    ).rejects.toThrow("Failed to load residential localities: missing");
  });
});
