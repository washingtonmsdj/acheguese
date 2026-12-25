import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 299B — getSellersWithAds agrupava getAllClassifieds (amplo de
// proposito p/ detalhe do dono) sem corte de status: vendido/pausado/
// pending/rejected mantem is_active=true, entao vendedor so com
// anuncio rejeitado aparecia na vitrine, active_ads_count contava
// nao-ativos e featured_ads exibia anuncio fora do ar. 291B/298B
// fecharam categoria/vendedor/busca/recentes/listagem; faltava a
// lista de vendedores.

const db = vi.hoisted(() => {
  const state: { rows: unknown[] } = { rows: [] };
  function makeBuilder() {
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "in", "or", "order", "limit", "range"]) {
      builder[method] = () => builder;
    }
    builder.then = (resolve: (v: { data: unknown; error: unknown }) => void) =>
      resolve({ data: state.rows, error: null });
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

import { getSellersWithAds } from "../classifieds.queries";

function row(id: string, sellerId: string, status: string) {
  return {
    id,
    title: `Anuncio ${id}`,
    description: "",
    price: 10,
    category: "geral",
    condition: "usado",
    photos: [],
    seller_id: sellerId,
    seller: { name: `Vendedor ${sellerId}`, avatar_url: null },
    slug: id,
    public_id: `pub-${id}`,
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
    status,
    is_active: true,
    is_featured: false,
    latitude: null,
    longitude: null,
    reach: null,
    created_at: "2026-12-18T00:00:00.000Z",
    updated_at: "2026-12-18T00:00:00.000Z",
  };
}

describe("onda 299B — vitrine de vendedores so status ACTIVE", () => {
  beforeEach(() => {
    db.state.rows = [
      row("a1", "seller-a", "active"),
      row("a2", "seller-a", "sold"),
      row("a3", "seller-a", "pending"),
      row("b1", "seller-b", "rejected"),
      row("c1", "seller-c", "inactive"),
      row("c2", "seller-c", "active"),
      row("c3", "seller-c", "active"),
    ];
  });

  it("vendedor sem anuncio ativo nao aparece; contagem e destaques so ativos", async () => {
    const sellers = await getSellersWithAds();
    expect(sellers.map((s) => s.id)).toEqual(["seller-c", "seller-a"]);
    const a = sellers.find((s) => s.id === "seller-a")!;
    expect(a.active_ads_count).toBe(1);
    expect(a.featured_ads.map((ad) => ad.id)).toEqual(["a1"]);
    const c = sellers.find((s) => s.id === "seller-c")!;
    expect(c.active_ads_count).toBe(2);
    expect(c.featured_ads.map((ad) => ad.id)).toEqual(["c2", "c3"]);
  });

  it("todos nao-ativos = lista vazia legitima", async () => {
    db.state.rows = [row("b1", "seller-b", "rejected")];
    await expect(getSellersWithAds()).resolves.toEqual([]);
  });
});
