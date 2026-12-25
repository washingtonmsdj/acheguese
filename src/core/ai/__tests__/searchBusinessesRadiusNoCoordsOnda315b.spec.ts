// Onda 315B — Busca IA de empresas: radiusKm explícito ("farmácia a 2 km",
// parseado pelo Edge) sem coordenadas no contexto (centerCoords null é o
// caso comum na BuscarPage sem nearby) caía no caminho servidor, que ignora
// o raio: empresa longe voltava como se estivesse dentro do raio pedido
// (sucesso falso de filtro). A 301B cobriu raio com coordenadas (espacial
// autoritativo), a 313B aberto_agora+raio com coordenadas e a 303B o mesmo
// fail-closed em serviços; empresas sem coordenadas ficou fora.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";

const mocks = vi.hoisted(() => ({
  getBusinessesList: vi.fn(),
  getBusinessesByIds: vi.fn(),
  getCanonicalUrl: vi.fn(),
  searchHybrid: vi.fn(),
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

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: { searchHybrid: mocks.searchHybrid },
}));

function intent(filters: AIIntent["filters"]): AIIntent {
  return {
    type: "business_search",
    query: "farmacia a 2 km",
    normalizedQuery: "farmacia",
    confidence: 0.9,
    filters,
    source: "ai",
  };
}

const serverBusiness = {
  id: "biz-longe",
  profile_id: "biz-longe",
  name: "Farmácia Longe",
  category: "farmacia",
  description: null,
  logo_url: null,
  slug: "farmacia-longe",
  geographic_path: "/br/ba/salvador/pituba",
  is_premium: false,
  is_verified: false,
  tem_delivery: false,
  rating: 4.5,
};

describe("busca IA de empresas: raio explícito sem coordenadas (onda 315B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCanonicalUrl.mockReturnValue("/empresas/farmacia-longe");
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [serverBusiness],
      nextPage: undefined,
    });
  });

  it("raio sem coordenadas falha fechado, nunca busca sem raio no servidor", async () => {
    await expect(
      new SearchBusinessesActionHandler().execute(
        intent({ tags: [], radiusKm: 2, category: "farmacia" }),
        { coordinates: null },
      ),
    ).rejects.toThrow(/raio/i);

    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
    expect(mocks.searchHybrid).not.toHaveBeenCalled();
  });

  it("raio com coordenadas inválidas falha fechado, sem espacial nem servidor", async () => {
    await expect(
      new SearchBusinessesActionHandler().execute(
        intent({ tags: [], radiusKm: 2 }),
        { coordinates: { latitude: Number.NaN, longitude: -38.5 } },
      ),
    ).rejects.toThrow(/raio/i);
    await expect(
      new SearchBusinessesActionHandler().execute(
        intent({ tags: [], radiusKm: 2 }),
        { coordinates: { latitude: -122.97, longitude: -38.5 } },
      ),
    ).rejects.toThrow(/raio/i);

    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
    expect(mocks.searchHybrid).not.toHaveBeenCalled();
  });

  it("aberto_agora + raio sem coordenadas também falha fechado", async () => {
    await expect(
      new SearchBusinessesActionHandler().execute(
        intent({ tags: ["aberto_agora"], radiusKm: 2 }),
        {},
      ),
    ).rejects.toThrow(/raio/i);

    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("sem raio explícito preserva o caminho servidor sem coordenadas", async () => {
    const { items } = await new SearchBusinessesActionHandler().execute(
      intent({ tags: [], category: "farmacia" }),
      { coordinates: null },
    );

    expect(mocks.getBusinessesList).toHaveBeenCalledTimes(1);
    expect(items.map((item) => item.id)).toEqual(["biz-longe"]);
    expect(items[0].distanceMeters).toBeUndefined();
  });

  it("raio com coordenadas válidas segue no espacial com o raio pedido", async () => {
    mocks.searchHybrid.mockResolvedValue([
      { id: "biz-perto", distance_meters: 800, name: "Perto", latitude: 0, longitude: 0 },
    ]);
    mocks.getBusinessesByIds.mockResolvedValue([
      {
        id: "biz-perto",
        name: "Farmácia Perto",
        category: "farmacia",
        description: null,
        logo: null,
        slug: "farmacia-perto",
        geographic_path: "/br/ba/salvador/pituba",
        is_premium: false,
        verified: false,
        rating: 4.8,
      },
    ]);

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent({ tags: [], radiusKm: 2 }),
      { coordinates: { latitude: -12.97, longitude: -38.5 } },
    );

    expect(mocks.searchHybrid).toHaveBeenCalledWith(
      expect.objectContaining({ radiusKm: 2, entityType: "business" }),
    );
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
    expect(items[0].distanceMeters).toBe(800);
  });
});
