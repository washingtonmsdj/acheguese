import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";

const mocks = vi.hoisted(() => ({
  getBusinessesList: vi.fn(),
  getBusinessesByIds: vi.fn(),
  getCanonicalUrl: vi.fn(),
  listTemporarilyClosedBusinessIds: vi.fn(),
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

vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: {
    listTemporarilyClosedBusinessIds: mocks.listTemporarilyClosedBusinessIds,
  },
}));

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: { searchHybrid: mocks.searchHybrid },
}));

const ALL_DAYS = [
  "domingo",
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
] as const;

function hours(open: boolean) {
  return Object.fromEntries(
    ALL_DAYS.map((day) => [
      day,
      open
        ? { open: "00:00", close: "23:59", closed: false }
        : { open: "00:00", close: "23:59", closed: true },
    ]),
  );
}

function business(index: number, open: boolean) {
  return {
    id: `biz-${index}`,
    profile_id: `biz-${index}`,
    name: `Pizzaria ${index}`,
    category: "restaurante",
    description: null,
    logo_url: null,
    slug: `pizzaria-${index}`,
    geographic_path: "/br/ba/salvador/pituba",
    rating: 4.5,
    is_premium: false,
    is_verified: true,
    tem_delivery: false,
    horario_funcionamento: hours(open),
  };
}

const openNowIntent: AIIntent = {
  type: "business_search",
  query: "pizzaria aberta agora",
  normalizedQuery: "pizzaria",
  confidence: 0.82,
  filters: { tags: ["aberto_agora"], category: "restaurante" },
  source: "fallback",
};

/** Simula o corte do servidor: só a página pedida volta. */
function servePage(dataset: ReturnType<typeof business>[]) {
  mocks.getBusinessesList.mockImplementation(
    async ({ pageSize }: { pageSize: number }) => ({
      businesses: dataset.slice(0, pageSize),
      nextPage: dataset.length > pageSize ? 1 : null,
    }),
  );
}

describe("SearchBusinessesActionHandler aberto_agora pool (onda 298B)", () => {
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

  it("acha aberta além das 20 primeiras (pool ampliado antes do filtro)", async () => {
    const dataset = [
      ...Array.from({ length: 44 }, (_, i) => business(i + 1, false)),
      business(45, true),
    ];
    servePage(dataset);

    const { items } = await new SearchBusinessesActionHandler().execute(
      openNowIntent,
      {},
    );

    expect(mocks.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 100 }),
    );
    expect(items.map((item) => item.id)).toEqual(["biz-45"]);
  });

  it("exclui temporariamente fechada do pool e mantém a próxima aberta", async () => {
    const dataset = [
      ...Array.from({ length: 44 }, (_, i) => business(i + 1, false)),
      business(45, true),
      business(46, true),
    ];
    servePage(dataset);
    mocks.listTemporarilyClosedBusinessIds.mockResolvedValue({
      data: ["biz-45"],
      error: null,
    });

    const { items } = await new SearchBusinessesActionHandler().execute(
      openNowIntent,
      {},
    );

    expect(items.map((item) => item.id)).toEqual(["biz-46"]);
  });

  it("exibição segue cortada em 20 após o filtro", async () => {
    servePage(Array.from({ length: 30 }, (_, i) => business(i + 1, true)));

    const { items } = await new SearchBusinessesActionHandler().execute(
      openNowIntent,
      {},
    );

    expect(items).toHaveLength(20);
    expect(items[0].id).toBe("biz-1");
    expect(items[19].id).toBe("biz-20");
  });

  it("sem aberto_agora mantém página 20 e não filtra por horário", async () => {
    servePage(Array.from({ length: 30 }, (_, i) => business(i + 1, false)));

    const { items } = await new SearchBusinessesActionHandler().execute(
      { ...openNowIntent, filters: { tags: [], category: "restaurante" } },
      {},
    );

    expect(mocks.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ pageSize: 20 }),
    );
    expect(items).toHaveLength(20);
    expect(mocks.listTemporarilyClosedBusinessIds).not.toHaveBeenCalled();
  });
});
