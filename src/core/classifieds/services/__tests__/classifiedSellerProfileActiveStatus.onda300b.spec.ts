import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 300B — perfil publico do vendedor vazava anuncio fora do ar:
// getClassifiedsBySeller filtrava so is_active (vendido/pausado/pending/
// rejected mantem is_active=true) e erro virava []; useVendedorPerfil
// contava/exibia esses anuncios (all_ads sem filtro) e catch->null
// transformava falha de leitura em "Vendedor nao encontrado", estado
// que a pagina renderizava sem distinguir erro. 291B/298B/299B
// fecharam categoria/busca/recentes/listagem/vitrine de vendedores;
// faltava o perfil do vendedor.

const db = vi.hoisted(() => {
  const state: {
    rows: unknown[];
    error: { message: string } | null;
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
      resolve: (v: { data: unknown; error: unknown }) => void,
    ) => resolve({ data: state.error ? null : state.rows, error: state.error });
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

import { getClassifiedsBySeller } from "../classifieds.queries";

function row(id: string, status: string) {
  return {
    id,
    title: `Anuncio ${id}`,
    description: "",
    price: 10,
    category: "geral",
    condition: "usado",
    photos: [],
    seller_id: "seller-a",
    seller: { name: "Vendedor A", avatar_url: null },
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

describe("onda 300B — anuncios do vendedor: so ACTIVE, erro propaga", () => {
  beforeEach(() => {
    db.state.rows = [row("a1", "active")];
    db.state.error = null;
    db.state.eqCalls = [];
  });

  it("consulta corta seller + is_active + status ACTIVE", async () => {
    const ads = await getClassifiedsBySeller("seller-a");
    expect(ads.map((ad) => ad.id)).toEqual(["a1"]);
    expect(db.state.eqCalls).toContainEqual(["seller_id", "seller-a"]);
    expect(db.state.eqCalls).toContainEqual(["is_active", true]);
    expect(db.state.eqCalls).toContainEqual(["status", "active"]);
  });

  it("erro de leitura lanca em vez de virar lista vazia", async () => {
    db.state.error = { message: "boom" };
    await expect(getClassifiedsBySeller("seller-a")).rejects.toEqual({
      message: "boom",
    });
  });

  it("vendedor sem anuncio ativo e vazio legitimo, sem erro", async () => {
    db.state.rows = [];
    await expect(getClassifiedsBySeller("seller-a")).resolves.toEqual([]);
  });

  it("hook nao mascara erro como nao-encontrado e all_ads sai dos ativos", () => {
    const hook = readFileSync(
      join(process.cwd(), "src/modules/classifieds/hooks/useVendedorPerfil.ts"),
      "utf8",
    );
    expect(hook).not.toContain("catch");
    expect(hook).toContain("ad.status === CLASSIFIED_STATUS.ACTIVE");
    expect(hook).toContain("const allAds = activeAds.map");
    expect(hook).toContain("refetch: query.refetch");
  });

  it("pagina distingue erro (com retry) de vendedor nao encontrado", () => {
    const page = readFileSync(
      join(
        process.cwd(),
        "src/modules/classifieds/pages/VendedorPerfilPage.tsx",
      ),
      "utf8",
    );
    expect(page).toContain("const { vendedor, isLoading, error, refetch }");
    expect(page.indexOf("if (error && !vendedor)")).toBeGreaterThan(-1);
    expect(page.indexOf("if (error && !vendedor)")).toBeLessThan(
      page.indexOf("Vendedor não encontrado"),
    );
    expect(page).toContain("onClick={() => void refetch()}");
  });
});
