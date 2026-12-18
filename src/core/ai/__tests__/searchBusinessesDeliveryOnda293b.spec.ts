import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";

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
  BusinessUrlService: { getCanonicalUrl: vi.fn(() => undefined) },
}));

vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: {
    listTemporarilyClosedBusinessIds: vi.fn(async () => ({ data: [], error: null })),
  },
}));

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: { searchHybrid: mocks.searchHybrid },
}));

function business(id: string, temDelivery: boolean) {
  return {
    id,
    profile_id: `profile-${id}`,
    name: `Pizzaria ${id}`,
    category: "restaurante",
    description: "",
    slug: `pizzaria-${id}`,
    geographic_path: null,
    is_premium: false,
    is_verified: false,
    tem_delivery: temDelivery,
    logo_url: null,
    rating: 4.5,
    horario_funcionamento: undefined,
  };
}

function intent(filters: AIIntent["filters"]): AIIntent {
  return {
    type: "business_search",
    query: "pizzaria com delivery",
    normalizedQuery: "pizzaria",
    confidence: 0.82,
    filters,
    source: "fallback",
  };
}

describe("SearchBusinessesActionHandler delivery (onda 293B)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("honra filters.delivery: exclui sem delivery e acha match alem das 20 primeiras", async () => {
    const semDelivery = Array.from({ length: 25 }, (_, i) =>
      business(`sem-${i}`, false),
    );
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [...semDelivery, business("com", true)],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent({ tags: ["delivery"], category: "restaurante", delivery: true }),
      {},
    );

    expect(items.map((item) => item.id)).toEqual(["profile-com"]);
    expect(items[0].badges).toContain("delivery");
    // Pool maior que o teto de exibicao: filtrar depois de cortar em 20
    // esconderia o match e afirmaria vazio falso.
    expect(mocks.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 100 }),
    );
  });

  it("com coordenadas nao usa o caminho espacial, que nao carrega tem_delivery", async () => {
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("sem", false), business("com", true)],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent({ tags: [], category: "restaurante", delivery: true }),
      { coordinates: { lat: -12.97, lng: -38.5 } },
    );

    expect(mocks.searchHybrid).not.toHaveBeenCalled();
    expect(items.map((item) => item.id)).toEqual(["profile-com"]);
  });

  it("tag delivery sem o campo delivery tambem filtra (provider Edge)", async () => {
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("sem", false), business("com", true)],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent({ tags: ["delivery"], category: "restaurante" }),
      {},
    );

    expect(items.map((item) => item.id)).toEqual(["profile-com"]);
  });

  it("sem pedido de delivery nao filtra nem amplia o pool", async () => {
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("sem", false), business("com", true)],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent({ tags: [], category: "restaurante", delivery: false }),
      {},
    );

    expect(items.map((item) => item.id)).toEqual([
      "profile-sem",
      "profile-com",
    ]);
    expect(mocks.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 20 }),
    );
  });
});
