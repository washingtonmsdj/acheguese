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

function business(
  id: string,
  overrides: { tem_delivery?: boolean; horario_funcionamento?: unknown } = {},
) {
  return {
    id,
    profile_id: id,
    name: `Pizzaria ${id}`,
    category: "pizzaria",
    description: "Pizza",
    slug: id,
    is_premium: false,
    is_verified: true,
    tem_delivery: overrides.tem_delivery ?? true,
    logo_url: undefined,
    rating: 4.5,
    geographic_path: "/br/ba/salvador/pituba",
    horario_funcionamento:
      "horario_funcionamento" in overrides
        ? overrides.horario_funcionamento
        : OPEN_ALL_DAY,
  };
}

const intent: AIIntent = {
  type: "business_search",
  query: "pizzaria com delivery a 2 km",
  normalizedQuery: "pizzaria",
  confidence: 0.9,
  filters: { delivery: true, radiusKm: 2, category: "pizzaria" },
  source: "edge",
};

const context = {
  locationId: "loc-pituba",
  coordinates: { latitude: -12.97, longitude: -38.5 },
  territoryFilter: { scope: "location", location_id: "loc-pituba" } as const,
};

describe("onda316b busca IA delivery + raio explícito", () => {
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

  it("honra o raio e o delivery: fora do raio e sem delivery ficam fora, ordenado por distância", async () => {
    mocks.searchHybrid.mockResolvedValue([
      { id: "perto-sem-delivery", distance_meters: 400, name: "A", latitude: 0, longitude: 0 },
      { id: "perto", distance_meters: 800, name: "B", latitude: 0, longitude: 0 },
      { id: "mais-perto", distance_meters: 300, name: "C", latitude: 0, longitude: 0 },
    ]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [
        business("longe-com-delivery"),
        business("perto-sem-delivery", { tem_delivery: false }),
        business("perto"),
        business("mais-perto"),
      ],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(intent, context);

    expect(mocks.searchHybrid).toHaveBeenCalledWith(
      expect.objectContaining({ radiusKm: 2, entityType: "business", limit: 100 }),
    );
    expect(mocks.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 100 }),
    );
    expect(mocks.getBusinessesByIds).not.toHaveBeenCalled();
    expect(items.map((item) => item.id)).toEqual(["mais-perto", "perto"]);
    expect(items[1].distanceMeters).toBe(800);
    expect(items[1].badges).toContain("0.8 km");
    expect(items[1].badges).toContain("delivery");
  });

  it("raio explícito vazio retorna vazio, sem fallback sem raio", async () => {
    mocks.searchHybrid.mockResolvedValue([]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("longe-com-delivery")],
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

  it("delivery + aberto_agora + raio aplica horário, delivery e raio juntos", async () => {
    mocks.searchHybrid.mockResolvedValue([
      { id: "aberta-perto", distance_meters: 600, name: "A", latitude: 0, longitude: 0 },
      { id: "fechada-perto", distance_meters: 500, name: "B", latitude: 0, longitude: 0 },
    ]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [
        business("aberta-longe"),
        business("fechada-perto", { horario_funcionamento: null }),
        business("aberta-perto"),
      ],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(
      { ...intent, filters: { ...intent.filters, tags: ["aberto_agora"] } },
      context,
    );

    expect(items.map((item) => item.id)).toEqual(["aberta-perto"]);
    expect(items[0].distanceMeters).toBe(600);
  });

  it("tag delivery (fallback do Edge) + raio também intersecta", async () => {
    mocks.searchHybrid.mockResolvedValue([
      { id: "perto", distance_meters: 700, name: "A", latitude: 0, longitude: 0 },
    ]);
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("longe"), business("perto")],
      nextPage: undefined,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(
      { ...intent, filters: { tags: ["delivery"], radiusKm: 2, category: "pizzaria" } },
      context,
    );

    expect(items.map((item) => item.id)).toEqual(["perto"]);
    expect(items[0].distanceMeters).toBe(700);
  });
});
