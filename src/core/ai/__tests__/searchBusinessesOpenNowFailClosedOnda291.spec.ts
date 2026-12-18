import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";

const mocks = vi.hoisted(() => ({
  getBusinessesList: vi.fn(),
  getBusinessesByIds: vi.fn(),
  listTemporarilyClosedBusinessIds: vi.fn(),
  searchHybrid: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getBusinessesList: mocks.getBusinessesList,
    getBusinessesByIds: mocks.getBusinessesByIds,
  },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: {
    getCanonicalUrl: vi.fn((ctx: { slug: string }) => `/empresas/${ctx.slug}`),
  },
}));

vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: {
    listTemporarilyClosedBusinessIds: mocks.listTemporarilyClosedBusinessIds,
  },
}));

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: { searchHybrid: mocks.searchHybrid },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: mocks.warn, error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const ALL_DAY = Object.fromEntries(
  ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"].map(
    (day) => [day, { open: "00:00", close: "23:59", closed: false }],
  ),
);

function business(id: string) {
  return {
    id,
    profile_id: `profile-${id}`,
    name: `Empresa ${id}`,
    category: "restaurante",
    description: "desc",
    slug: `empresa-${id}`,
    geographic_path: "/br/ba/salvador/pituba",
    is_premium: false,
    is_verified: true,
    tem_delivery: false,
    logo_url: null,
    rating: 4.5,
    horario_funcionamento: ALL_DAY,
  };
}

const openNowIntent = {
  type: "business_search",
  query: "pizzaria aberta",
  normalizedQuery: "pizzaria",
  confidence: 0.9,
  filters: { tags: ["aberto_agora"], category: "restaurante" },
  source: "fallback",
} as unknown as AIIntent;

const context = {
  locationId: "loc-1",
  territoryFilter: { scope: "location", location_id: "loc-1" },
} as never;

describe("SearchBusinessesActionHandler aberto_agora fail-closed (onda 291B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("aberta"), business("fechada-temp")],
    });
  });

  it("erro ao consultar fechamento temporário não afirma aberto: retorna vazio e sinaliza", async () => {
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({
      data: null,
      error: "boom",
    });

    const { items } = await new SearchBusinessesActionHandler().execute(openNowIntent, context);

    expect(items).toEqual([]);
    expect(mocks.warn).toHaveBeenCalled();
  });

  it("resposta desconhecida (data null sem erro) também é fail-closed", async () => {
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({ data: null, error: null });

    const { items } = await new SearchBusinessesActionHandler().execute(openNowIntent, context);

    expect(items).toEqual([]);
    expect(mocks.warn).toHaveBeenCalled();
  });

  it("exclui só a temporariamente fechada e mantém a aberta comprovada", async () => {
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({
      data: ["fechada-temp"],
      error: null,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(openNowIntent, context);

    expect(items.map((item) => item.id)).toEqual(["profile-aberta"]);
  });

  it("empresa sem id verificável não aparece como aberta", async () => {
    mocks.getBusinessesList.mockResolvedValue({
      businesses: [business("aberta"), { ...business("x"), id: "" }],
    });
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({ data: [], error: null });

    const { items } = await new SearchBusinessesActionHandler().execute(openNowIntent, context);

    expect(items.map((item) => item.id)).toEqual(["profile-aberta"]);
    expect(mocks.listTemporarilyClosedBusinessIds).toHaveBeenCalledWith(["aberta"]);
  });

  it("sem aberto_agora, busca comum não consulta fechamento nem é bloqueada", async () => {
    const intent = {
      ...openNowIntent,
      filters: { tags: [], category: "restaurante" },
    } as unknown as AIIntent;

    const { items } = await new SearchBusinessesActionHandler().execute(intent, context);

    expect(items).toHaveLength(2);
    expect(mocks.listTemporarilyClosedBusinessIds).not.toHaveBeenCalled();
  });
});
