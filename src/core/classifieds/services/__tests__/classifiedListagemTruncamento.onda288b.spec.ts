import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 288B — listagem/filtros de classificados sem truncamento silencioso.
// getAllClassifieds (listagem + resolucao de slug) e
// getNeighborhoodsWithClassifieds (filtro de bairros com contagem)
// faziam select sem range: o PostgREST corta em 1000 linhas sem erro,
// entao anuncios alem do teto sumiam da listagem/filtros cliente e da
// resolucao de URL (404 falso), e a contagem por bairro mentia.
// Alem disso, falha ao expandir descendentes do territorio caia em
// silencio pro filtro exato — listagem parcial apresentada como total.
// Agora: leitura exaustiva paginada (mesmo padrao da fila admin, onda
// 281) e erro de expansao propaga (erro != parcial).

const POSTGREST_CAP = 1000;

const db = vi.hoisted(() => {
  const state: {
    rows: unknown[];
    error: unknown;
    failOnRangeFrom: number | null;
    rangeCalls: Array<[number, number]>;
    descendantError: unknown;
    descendantIds: string[];
  } = {
    rows: [],
    error: null,
    failOnRangeFrom: null,
    rangeCalls: [],
    descendantError: null,
    descendantIds: [],
  };

  function makeBuilder() {
    let range: [number, number] | null = null;
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "in", "or", "order", "limit"]) {
      builder[method] = () => builder;
    }
    builder.range = (from: number, to: number) => {
      range = [from, to];
      state.rangeCalls.push([from, to]);
      return builder;
    };
    builder.then = (
      resolve: (value: { data: unknown; error: unknown }) => void,
    ) => {
      if (state.error) return resolve({ data: null, error: state.error });
      if (range && state.failOnRangeFrom === range[0]) {
        return resolve({
          data: null,
          error: { message: "page boom", code: "XX000" },
        });
      }
      // Simula o teto do PostgREST: sem range, no maximo 1000 linhas.
      const data = range
        ? state.rows.slice(range[0], Math.min(range[1] + 1, range[0] + POSTGREST_CAP))
        : state.rows.slice(0, POSTGREST_CAP);
      return resolve({ data, error: null });
    };
    return builder;
  }

  return { state, from: vi.fn(() => makeBuilder()) };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
  LocationHierarchyReadService: {
    getDescendantIds: vi.fn(async () => {
      if (db.state.descendantError) throw db.state.descendantError;
      return db.state.descendantIds;
    }),
  },
}));
vi.mock("@/core/location/services/LocationService", () => ({
  LocationService: class {
    async getLocationById() {
      return { location: { type: "city", parent_id: null } };
    }
  },
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));

import {
  getAllClassifieds,
  getNeighborhoodsWithClassifieds,
} from "../classifieds.queries";

function classifiedRow(index: number) {
  return {
    id: `ad-${index}`,
    title: `Anuncio ${index}`,
    description: "",
    price: 10,
    category: "geral",
    condition: "usado",
    photos: [],
    seller_id: "seller-1",
    slug: `anuncio-${index}`,
    public_id: `pub-${index}`,
    category_id: null,
    subcategory_id: null,
    location_id: "loc-1",
    territory: {
      id: "loc-1",
      name: "Centro",
      slug: "centro",
      type: "district",
      parent_id: "city-1",
      geographic_path: "cidade/centro",
    },
    classified_categories: null,
    classified_subcategories: null,
    seller: null,
    status: "active",
    is_active: true,
    is_featured: false,
    latitude: null,
    longitude: null,
    reach: null,
    created_at: "2026-12-18T00:00:00.000Z",
    updated_at: "2026-12-18T00:00:00.000Z",
  };
}

beforeEach(() => {
  db.state.rows = [];
  db.state.error = null;
  db.state.failOnRangeFrom = null;
  db.state.rangeCalls = [];
  db.state.descendantError = null;
  db.state.descendantIds = [];
});

describe("classificados listagem sem truncamento (onda 288B)", () => {
  it("getAllClassifieds le alem do teto de 1000 paginando ate esgotar", async () => {
    db.state.rows = Array.from({ length: 2500 }, (_, i) => classifiedRow(i));

    const result = await getAllClassifieds({ scope: "none" });

    expect(result).toHaveLength(2500);
    expect(result[2499].id).toBe("ad-2499");
    expect(db.state.rangeCalls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("erro numa pagina seguinte lanca — parcial nunca vira total", async () => {
    db.state.rows = Array.from({ length: 1500 }, (_, i) => classifiedRow(i));
    db.state.failOnRangeFrom = 1000;

    await expect(getAllClassifieds({ scope: "none" })).rejects.toMatchObject({
      message: "page boom",
    });
  });

  it("vazio real continua [] com uma unica pagina", async () => {
    await expect(getAllClassifieds({ scope: "none" })).resolves.toEqual([]);
    expect(db.state.rangeCalls).toEqual([[0, 999]]);
  });

  it("falha ao expandir descendentes propaga (nao vira filtro exato parcial)", async () => {
    db.state.rows = [classifiedRow(0)];
    db.state.descendantError = { message: "rpc boom", code: "XX000" };

    await expect(
      getAllClassifieds({ scope: "location", location_id: "city-1" }),
    ).rejects.toMatchObject({ message: "rpc boom" });
  });

  it("contagem por bairro soma alem do teto de 1000", async () => {
    const bairro = (id: string, name: string) => ({
      location_id: id,
      locations: { id, name, slug: name.toLowerCase(), parent_id: "city-1" },
    });
    db.state.rows = [
      ...Array.from({ length: 1200 }, () => bairro("loc-a", "Alfa")),
      ...Array.from({ length: 300 }, () => bairro("loc-b", "Beta")),
    ];

    const result = await getNeighborhoodsWithClassifieds("city-1");

    expect(result).toEqual([
      { location_id: "loc-a", location_name: "Alfa", location_slug: "alfa", count: 1200 },
      { location_id: "loc-b", location_name: "Beta", location_slug: "beta", count: 300 },
    ]);
  });

  it("erro na contagem por bairro lanca (nao vira lista vazia)", async () => {
    db.state.error = { message: "boom", code: "XX000" };

    await expect(getNeighborhoodsWithClassifieds("city-1")).rejects.toMatchObject({
      message: "boom",
    });
  });
});
