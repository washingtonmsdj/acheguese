import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";

// Onda 317B — o filtro textual do caminho espacial da busca IA casava a
// normalizedQuery como frase exata num campo só: "salao de beleza" nunca
// casava "Salão Beleza Pura"/categoria "beleza" dentro do raio (vazio
// falso; com radiusKm explícito o espacial é autoritativo — 301B — e nem
// o fallback servidor salva). Mesmo contrato multi-termo do federado
// (308B) e do Perto de mim/feed: todos os termos, qualquer campo,
// acento/caixa dobrados.

const mocks = vi.hoisted(() => ({
  getBusinessesList: vi.fn(),
  getBusinessesByIds: vi.fn(),
  getCanonicalUrl: vi.fn(),
  searchHybrid: vi.fn(),
  listTemporarilyClosedBusinessIds: vi.fn(),
}));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getBusinessesList: mocks.getBusinessesList,
    getBusinessesByIds: mocks.getBusinessesByIds,
  },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: mocks.getCanonicalUrl },
}));

vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: {
    listTemporarilyClosedBusinessIds: mocks.listTemporarilyClosedBusinessIds,
  },
}));

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: { searchHybrid: mocks.searchHybrid },
}));

function spatialBusiness(
  id: string,
  name: string,
  category: string,
  description: string,
) {
  return {
    id,
    name,
    category,
    description,
    slug: id,
    is_premium: false,
    verified: true,
    logo: undefined,
    rating: 4.5,
    geographic_path: "/br/ba/salvador/pituba",
  };
}

const context = {
  locationId: "loc-pituba",
  coordinates: { latitude: -12.97, longitude: -38.5 },
  territoryFilter: { scope: "location", location_id: "loc-pituba" } as const,
};

function intent(normalizedQuery: string, radiusKm?: number): AIIntent {
  return {
    type: "business_search",
    query: normalizedQuery,
    normalizedQuery,
    confidence: 0.9,
    filters: { tags: [], radiusKm },
    source: "ai",
  };
}

describe("onda317b busca IA espacial multi-termo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCanonicalUrl.mockImplementation(
      (ctx: { slug: string }) => `/ba/salvador/pituba/empresas/${ctx.slug}`,
    );
    mocks.getBusinessesList.mockResolvedValue({ businesses: [] });
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({
      data: [],
      error: null,
    });
  });

  it("termos em qualquer ordem/campo casam dentro do raio, com distância", async () => {
    mocks.searchHybrid.mockResolvedValue([
      { id: "salao", distance_meters: 800 },
      { id: "barbearia", distance_meters: 300 },
    ]);
    mocks.getBusinessesByIds.mockResolvedValue([
      spatialBusiness("salao", "Salão Beleza Pura", "beleza", "Cortes e escova"),
      spatialBusiness("barbearia", "Barbearia Central", "beleza", "Cortes masculinos"),
    ]);

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent("beleza salao", 2),
      context,
    );

    expect(items.map((item) => item.id)).toEqual(["salao"]);
    expect(items[0].distanceMeters).toBe(800);
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("frase com conectivo casa nome+categoria+descrição dobrados", async () => {
    mocks.searchHybrid.mockResolvedValue([{ id: "salao", distance_meters: 500 }]);
    mocks.getBusinessesByIds.mockResolvedValue([
      spatialBusiness(
        "salao",
        "Salão Beleza Pura",
        "beleza",
        "Referência de beleza no bairro",
      ),
    ]);

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent("salao de beleza", 2),
      context,
    );

    expect(items.map((item) => item.id)).toEqual(["salao"]);
  });

  it("termo ausente não casa: espacial vazio cai no fallback sem raio", async () => {
    mocks.searchHybrid.mockResolvedValue([{ id: "salao", distance_meters: 500 }]);
    mocks.getBusinessesByIds.mockResolvedValue([
      spatialBusiness("salao", "Salão Beleza Pura", "beleza", "Cortes e escova"),
    ]);

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent("salao farmacia"),
      context,
    );

    expect(items).toEqual([]);
    expect(mocks.getBusinessesList).toHaveBeenCalledTimes(1);
  });

  it("termo impesquisável nunca lista tudo do raio", async () => {
    mocks.searchHybrid.mockResolvedValue([{ id: "salao", distance_meters: 500 }]);
    mocks.getBusinessesByIds.mockResolvedValue([
      spatialBusiness("salao", "Salão Beleza Pura", "beleza", "Cortes e escova"),
    ]);

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent("%%%"),
      context,
    );

    expect(items).toEqual([]);
  });

  it("termo único segue casando como antes", async () => {
    mocks.searchHybrid.mockResolvedValue([{ id: "farmacia", distance_meters: 400 }]);
    mocks.getBusinessesByIds.mockResolvedValue([
      spatialBusiness("farmacia", "Farmácia Central", "farmacia", "Remédios"),
    ]);

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent("farmacia", 2),
      context,
    );

    expect(items.map((item) => item.id)).toEqual(["farmacia"]);
    expect(items[0].distanceMeters).toBe(400);
  });
});
