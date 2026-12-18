import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 298B — a 291B estabeleceu o criterio publico (is_active +
// status ACTIVE, pois vendido/pausado/pending/rejected mantem
// is_active=true: mutations so mudam status) em categoria/vendedor,
// mas tres vitrines ficaram de fora: searchClassifieds (busca
// global, so is_active), getRecentClassifieds (landing, sem filtro
// nenhum e erro virando lista vazia) e a listagem/relacionados do
// useClassificados (getAllClassifieds amplo, sem corte de status).
// getAll segue amplo de proposito: a resolucao de URL do detalhe
// precisa alcancar vendido/pending do dono.

const db = vi.hoisted(() => {
  const state: {
    rows: unknown[];
    error: unknown;
    eqCalls: Array<[string, unknown]>;
  } = { rows: [], error: null, eqCalls: [] };

  function makeBuilder() {
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "in", "or", "order", "limit", "range"]) {
      builder[method] = () => builder;
    }
    builder.eq = (column: string, value: unknown) => {
      state.eqCalls.push([column, value]);
      return builder;
    };
    builder.then = (
      resolve: (value: { data: unknown; error: unknown }) => void,
    ) => {
      if (state.error) return resolve({ data: null, error: state.error });
      return resolve({ data: state.rows, error: null });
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

import { getRecentClassifieds, searchClassifieds } from "../classifieds.queries";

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

describe("onda 298B — vitrine publica so status ACTIVE", () => {
  beforeEach(() => {
    db.state.rows = [classifiedRow(1)];
    db.state.error = null;
    db.state.eqCalls = [];
  });

  it("searchClassifieds exige is_active + status active", async () => {
    const result = await searchClassifieds("sofa");
    expect(result).toHaveLength(1);
    expect(db.state.eqCalls).toContainEqual(["is_active", true]);
    expect(db.state.eqCalls).toContainEqual(["status", "active"]);
  });

  it("getRecentClassifieds exige is_active + status active", async () => {
    const result = await getRecentClassifieds(6);
    expect(result).toHaveLength(1);
    expect(db.state.eqCalls).toContainEqual(["is_active", true]);
    expect(db.state.eqCalls).toContainEqual(["status", "active"]);
  });

  it("getRecentClassifieds propaga erro (erro != nenhum anuncio)", async () => {
    db.state.error = { message: "boom", code: "XX000" };
    await expect(getRecentClassifieds(6)).rejects.toMatchObject({
      message: "boom",
    });
  });

  it("useClassificados corta lifecycle na vitrine sem estreitar getAll", () => {
    const hook = readFileSync(
      "src/core/classifieds/hooks/useClassificados.ts",
      "utf8",
    );
    expect(hook).toContain("item.status === CLASSIFIED_STATUS.ACTIVE");
    const queries = readFileSync(
      "src/core/classifieds/services/classifieds.queries.ts",
      "utf8",
    );
    const getAll = queries.slice(
      queries.indexOf("export async function getAllClassifieds"),
      queries.indexOf("export async function searchClassifieds"),
    );
    expect(getAll).not.toContain('eq("status"');
  });
});
