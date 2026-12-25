import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";

// Onda 301B (Busca) — busca IA espacial:
// 1) filtro de texto era sensível a acento: normalizedQuery vem sem acento
//    ("farmacia", RuleBasedAIProvider.normalize) e "Farmácia Central" /
//    categoria "farmácia" nunca casavam no includes() — match real dentro
//    do raio sumia e caía no fallback servidor sem distância/raio.
// 2) radiusKm explícito (pedido do usuário, ex. "a 2 km") era ignorado no
//    fallback: espacial vazio/erro caía na busca servidor sem raio e
//    devolvia empresa longe como se estivesse dentro do raio pedido.
//    Sem radiusKm explícito o fallback atual (raio heurístico de 8 km)
//    é preservado.

const mocks = vi.hoisted(() => ({
  getBusinessesList: vi.fn(),
  getBusinessesByIds: vi.fn(),
  searchHybrid: vi.fn(),
}));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getBusinessesList: mocks.getBusinessesList,
    getBusinessesByIds: mocks.getBusinessesByIds,
  },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: vi.fn(() => "/empresa") },
}));

vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: { listTemporarilyClosedBusinessIds: vi.fn() },
}));

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: { searchHybrid: mocks.searchHybrid },
}));

const context = {
  coordinates: { latitude: -12.97, longitude: -38.5 },
  locationId: "loc-1",
};

function intent(overrides: Partial<AIIntent["filters"]> = {}): AIIntent {
  return {
    type: "business_search",
    query: "farmacia a 2 km",
    normalizedQuery: "farmacia",
    confidence: 0.8,
    filters: { tags: [], category: "farmacia", ...overrides },
    source: "ai",
  };
}

const farmacia = {
  id: "biz-1",
  name: "Farmácia Central",
  category: "farmácia",
  description: "Remédios e perfumaria",
  slug: "farmacia-central",
  geographic_path: "ba/salvador/pituba",
  is_premium: false,
  verified: true,
  logo: null,
  rating: 4.8,
};

describe("SearchBusinessesActionHandler espacial (onda 301B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [{ ...farmacia, profile_id: "biz-far", name: "Farmácia Longe" }],
      nextPage: undefined,
    });
  });

  it("casa texto sem acento com nome/categoria acentuados dentro do raio", async () => {
    mocks.searchHybrid.mockResolvedValue([{ id: "biz-1", distance_meters: 800 }]);
    mocks.getBusinessesByIds.mockResolvedValue([farmacia]);

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent({ radiusKm: 2 }),
      context,
    );

    expect(items.map((item) => item.id)).toEqual(["biz-1"]);
    expect(items[0].distanceMeters).toBe(800);
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("radiusKm explícito vazio não cai no servidor sem raio", async () => {
    mocks.searchHybrid.mockResolvedValue([]);
    mocks.getBusinessesByIds.mockResolvedValue([]);

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent({ radiusKm: 2 }),
      context,
    );

    expect(items).toEqual([]);
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("radiusKm explícito com erro espacial propaga (erro != vazio/sem raio)", async () => {
    mocks.searchHybrid.mockRejectedValue(new Error("spatial down"));

    await expect(
      new SearchBusinessesActionHandler().execute(intent({ radiusKm: 2 }), context),
    ).rejects.toThrow("spatial down");
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("sem radiusKm explícito preserva fallback servidor (raio heurístico)", async () => {
    mocks.searchHybrid.mockResolvedValue([]);
    mocks.getBusinessesByIds.mockResolvedValue([]);

    const { items } = await new SearchBusinessesActionHandler().execute(intent(), context);

    expect(mocks.searchHybrid).toHaveBeenCalledWith(
      expect.objectContaining({ radiusKm: 8 }),
    );
    expect(mocks.getBusinessesList).toHaveBeenCalledTimes(1);
    expect(items.map((item) => item.id)).toEqual(["biz-far"]);
  });

  it("sem radiusKm explícito, erro espacial segue caindo no servidor", async () => {
    mocks.searchHybrid.mockRejectedValue(new Error("spatial down"));

    const { items } = await new SearchBusinessesActionHandler().execute(intent(), context);

    expect(items.map((item) => item.id)).toEqual(["biz-far"]);
  });
});
