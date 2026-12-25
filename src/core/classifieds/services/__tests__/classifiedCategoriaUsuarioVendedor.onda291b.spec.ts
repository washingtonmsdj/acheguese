import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 291B — pendencia registrada na 288B: getClassifiedsByCategory e
// getUserClassifieds (e a irma getClassifiedsBySeller) faziam select
// sem range: teto silencioso de 1000 do PostgREST truncava categoria,
// contagem do ecossistema e anuncios do vendedor. Alem disso o filtro
// publico so exigia is_active — vendido/inativo/rejeitado mantem
// is_active=true (mutations so mudam status) e vazava como "ativo".
// Agora: leitura exaustiva paginada (helper da 288B), status ACTIVE
// nas leituras publicas, erro de pagina propaga (parcial != total).

const POSTGREST_CAP = 1000;

const db = vi.hoisted(() => {
  const state: {
    rows: unknown[];
    error: unknown;
    failOnRangeFrom: number | null;
    rangeCalls: Array<[number, number]>;
    eqCalls: Array<[string, unknown]>;
  } = { rows: [], error: null, failOnRangeFrom: null, rangeCalls: [], eqCalls: [] };

  function makeBuilder() {
    let range: [number, number] | null = null;
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "in", "or", "order", "limit"]) {
      builder[method] = () => builder;
    }
    builder.eq = (column: string, value: unknown) => {
      state.eqCalls.push([column, value]);
      return builder;
    };
    builder.range = (from: number, to: number) => {
      range = [from, to];
      state.rangeCalls.push([from, to]);
      return builder;
    };
    builder.then = (resolve: (value: { data: unknown; error: unknown }) => void) => {
      if (state.error) return resolve({ data: null, error: state.error });
      if (range && state.failOnRangeFrom === range[0]) {
        return resolve({ data: null, error: { message: "page boom", code: "XX000" } });
      }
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
  LocationHierarchyReadService: { getDescendantIds: vi.fn(async () => []) },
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
  getClassifiedsByCategory,
  getClassifiedsBySeller,
  getUserClassifieds,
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
  db.state.eqCalls = [];
});

describe("classificados categoria/usuario/vendedor (onda 291B)", () => {
  it("getClassifiedsByCategory le alem do teto e exige status active", async () => {
    db.state.rows = Array.from({ length: 1500 }, (_, i) => classifiedRow(i));

    const result = await getClassifiedsByCategory("geral");

    expect(result).toHaveLength(1500);
    expect(db.state.rangeCalls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(db.state.eqCalls).toContainEqual(["status", "active"]);
    expect(db.state.eqCalls).toContainEqual(["category", "geral"]);
  });

  it("getUserClassifieds le alem do teto sem filtro de status (dono)", async () => {
    db.state.rows = Array.from({ length: 2100 }, (_, i) => classifiedRow(i));

    const result = await getUserClassifieds("seller-1");

    expect(result).toHaveLength(2100);
    expect(db.state.rangeCalls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    expect(db.state.eqCalls).not.toContainEqual(["status", "active"]);
  });

  it("getClassifiedsBySeller le alem do teto e exige status active", async () => {
    db.state.rows = Array.from({ length: 1001 }, (_, i) => classifiedRow(i));

    const result = await getClassifiedsBySeller("seller-1");

    expect(result).toHaveLength(1001);
    expect(db.state.eqCalls).toContainEqual(["status", "active"]);
    expect(db.state.eqCalls).toContainEqual(["seller_id", "seller-1"]);
  });

  it("erro numa pagina seguinte lanca — parcial nunca vira total", async () => {
    db.state.rows = Array.from({ length: 1500 }, (_, i) => classifiedRow(i));
    db.state.failOnRangeFrom = 1000;

    await expect(getUserClassifieds("seller-1")).rejects.toMatchObject({
      message: "page boom",
    });
    await expect(getClassifiedsByCategory("geral")).rejects.toMatchObject({
      message: "page boom",
    });
  });

  it("vazio real continua [] com uma unica pagina", async () => {
    await expect(getClassifiedsBySeller("seller-1")).resolves.toEqual([]);
    expect(db.state.rangeCalls).toEqual([[0, 999]]);
  });
});
