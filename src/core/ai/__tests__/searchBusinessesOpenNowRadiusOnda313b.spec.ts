import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";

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

const OPEN_ALL_DAY = Object.fromEntries(
  ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"].map(
    (day) => [day, { open: "00:00", close: "23:59", closed: false }],
  ),
);

function business(id: string) {
  return {
    id,
    profile_id: id,
    name: `Farmácia ${id}`,
    category: "farmacia",
    description: "Aberta",
    slug: id,
    is_premium: false,
    is_verified: true,
    tem_delivery: false,
    logo_url: undefined,
    rating: 4.5,
    geographic_path: "/br/ba/salvador/pituba",
    horario_funcionamento: OPEN_ALL_DAY,
  };
}

const intent: AIIntent = {
  type: "business_search",
  query: "farmácia aberta agora a 2 km",
  normalizedQuery: "farmacia",
  confidence: 0.9,
  filters: { tags: ["aberto_agora"], radiusKm: 2, category: "farmacia" },
  source: "edge",
};

const context = {
  locationId: "loc-pituba",
  coordinates: { latitude: -12.97, longitude: -38.5 },
  territoryFilter: { scope: "location", location_id: "loc-pituba" } as const,
};

describe("onda313b busca IA aberto_agora + raio explícito", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCanonicalUrl.mockImplementation(
      (ctx: { slug: string }) => `/ba/salvador/pituba/empresas/${ctx.slug}`,
    );
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({
      data: [],
      error: null,
    });
  });

  it("não devolve empresa aberta fora do raio pedido e exibe distância", async () => {
    mocks.searchHybrid.mockResolvedValue([
      { id: "perto", distance_meters: 800, name: "Perto", latitude: 0, longitude: 0 },
    ]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("longe"), business("perto")],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(intent, context);

    expect(mocks.searchHybrid).toHaveBeenCalledWith(
      expect.objectContaining({ radiusKm: 2, entityType: "business" }),
    );
    expect(items.map((item) => item.id)).toEqual(["perto"]);
    expect(items[0].distanceMeters).toBe(800);
    expect(items[0].badges).toContain("0.8 km");
  });

  it("raio explícito vazio retorna vazio, sem fallback sem raio", async () => {
    mocks.searchHybrid.mockResolvedValue([]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("longe")],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(intent, context);

    expect(items).toEqual([]);
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("erro espacial com raio explícito propaga (erro ≠ vazio)", async () => {
    mocks.searchHybrid.mockRejectedValue(new Error("rpc fora do ar"));

    await expect(
      new SearchBusinessesActionHandler().execute(intent, context),
    ).rejects.toThrow("rpc fora do ar");
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("sem raio explícito, aberto_agora preserva caminho servidor sem espacial", async () => {
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("perto")],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(
      { ...intent, filters: { tags: ["aberto_agora"], category: "farmacia" } },
      context,
    );

    expect(mocks.searchHybrid).not.toHaveBeenCalled();
    expect(items.map((item) => item.id)).toEqual(["perto"]);
    expect(items[0].distanceMeters).toBeUndefined();
  });
});
