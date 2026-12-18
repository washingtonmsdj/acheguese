import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AIIntent } from "../domain/types";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";
import { AIOrchestratorService } from "../orchestrator/AIOrchestratorService";
import { IntentParser } from "../intent/IntentParser";
import type { IActionHandler } from "../actions/IActionHandler";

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
  BusinessUrlService: {
    getCanonicalUrl: mocks.getCanonicalUrl,
  },
}));

vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: {
    listTemporarilyClosedBusinessIds: vi.fn(),
  },
}));

vi.mock("@/core/professional", () => ({
  ProfessionalService: { getProfessionals: vi.fn() },
}));

vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {
    getCanonicalUrlFromGeographicPath: vi.fn(),
    resolveByProfessionalDataId: vi.fn(),
    resolveById: vi.fn(),
    getCanonicalUrl: vi.fn(),
  },
}));

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: {
    searchHybrid: mocks.searchHybrid,
  },
}));

const intent: AIIntent = {
  type: "business_search",
  query: "pizzaria perto de mim",
  normalizedQuery: "pizzaria",
  confidence: 0.9,
  filters: { tags: [], radiusKm: 8, category: "restaurante" },
  source: "fallback",
};

const context = {
  locationId: "loc-1",
  coordinates: { latitude: -12.97, longitude: -38.5 },
  territoryFilter: { scope: "location" as const, location_id: "loc-1" },
};

function spatialRow(id: string, distance: number) {
  return { id, distance_meters: distance, name: id, latitude: 0, longitude: 0 };
}

function businessRow(id: string, category = "restaurante", name = `Pizzaria ${id}`) {
  return {
    id,
    name,
    category,
    slug: id,
    rating: 4.5,
    is_premium: false,
    verified: true,
    geographic_path: "ba/salvador/pituba",
    description: "",
  };
}

describe("busca espacial IA — categoria e truncamento (onda 292B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCanonicalUrl.mockImplementation(
      (ctx: { slug: string }) => `/ba/salvador/pituba/empresas/${ctx.slug}`,
    );
    mocks.getBusinessesList.mockResolvedValue({ businesses: [], nextPage: undefined });
  });

  it("honra filters.category no caminho espacial em vez de devolver outra categoria", async () => {
    mocks.searchHybrid.mockResolvedValue([spatialRow("a", 100), spatialRow("b", 200)]);
    mocks.getBusinessesByIds.mockResolvedValue([
      businessRow("a", "servicos"),
      businessRow("b", "restaurante"),
    ]);

    const result = await new SearchBusinessesActionHandler().execute(intent, context);

    expect(result.items.map((item) => item.id)).toEqual(["b"]);
    expect(result.truncated).toBe(false);
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("encontra match alem das 30 mais proximas e ordena por distancia", async () => {
    const rows = Array.from({ length: 35 }, (_, i) => spatialRow(`biz-${i}`, (i + 1) * 100));
    mocks.searchHybrid.mockResolvedValue(rows);
    // getBusinessesByIds nao garante ordem; devolve invertido de proposito.
    mocks.getBusinessesByIds.mockResolvedValue(
      rows
        .map((row, i) =>
          businessRow(row.id, "restaurante", i >= 30 ? `Pizzaria ${row.id}` : `Loja ${row.id}`),
        )
        .reverse(),
    );

    const result = await new SearchBusinessesActionHandler().execute(intent, context);

    expect(mocks.searchHybrid).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 200 }),
    );
    expect(result.items.map((item) => item.id)).toEqual([
      "biz-30",
      "biz-31",
      "biz-32",
      "biz-33",
      "biz-34",
    ]);
    expect(result.items[0].distanceMeters).toBe(3100);
    expect(result.truncated).toBe(false);
  });

  it("sinaliza truncamento quando os matches passam do teto de exibicao", async () => {
    const rows = Array.from({ length: 40 }, (_, i) => spatialRow(`biz-${i}`, (i + 1) * 100));
    mocks.searchHybrid.mockResolvedValue(rows);
    mocks.getBusinessesByIds.mockResolvedValue(rows.map((row) => businessRow(row.id)));

    const result = await new SearchBusinessesActionHandler().execute(intent, context);

    expect(result.items).toHaveLength(30);
    expect(result.items[0].id).toBe("biz-0");
    expect(result.truncated).toBe(true);
  });

  it("sinaliza truncamento quando o pool espacial volta cheio", async () => {
    const rows = Array.from({ length: 200 }, (_, i) => spatialRow(`biz-${i}`, (i + 1) * 10));
    mocks.searchHybrid.mockResolvedValue(rows);
    mocks.getBusinessesByIds.mockResolvedValue(
      rows.map((row, i) =>
        businessRow(row.id, "restaurante", i === 0 ? "Pizzaria Unica" : `Loja ${row.id}`),
      ),
    );

    const result = await new SearchBusinessesActionHandler().execute(intent, context);

    expect(result.items).toHaveLength(1);
    expect(result.truncated).toBe(true);
  });

  it("orquestrador nao apresenta subset truncado como total", async () => {
    const handler: IActionHandler = {
      type: "business_search",
      execute: vi.fn().mockResolvedValue({
        items: [{ id: "a", kind: "business", title: "Pizzaria A", badges: [] }],
        truncated: true,
      }),
    };
    class MockIntentParser extends IntentParser {
      override parse = vi.fn().mockResolvedValue(intent);
    }

    const result = await new AIOrchestratorService(new MockIntentParser(), [handler]).search({
      query: "pizzaria perto de mim",
      context: {},
      allowedIntentTypes: ["business_search"],
    });

    expect(result.truncated).toBe(true);
    expect(result.message).toContain("pode haver mais");
    expect(result.message).not.toContain("encontrado(s).");
  });
});
