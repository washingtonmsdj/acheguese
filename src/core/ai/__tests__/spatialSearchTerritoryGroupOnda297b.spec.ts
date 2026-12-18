import { beforeEach, describe, expect, it, vi } from "vitest";
import { SearchBusinessesActionHandler } from "../actions/SearchBusinessesActionHandler";
import type { AIActionContext, AIIntent } from "../domain/types";
import { BusinessService } from "@/core/business/services/BusinessService";
import { spatialSearchService } from "@/core/geospatial";

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getBusinessesList: vi.fn(),
    getBusinessesByIds: vi.fn(),
  },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: {
    getCanonicalUrl: vi.fn(() => undefined),
  },
}));

vi.mock("@/core/business/BusinessHoursService", () => ({
  BusinessHoursService: {
    listTemporarilyClosedBusinessIds: vi.fn(),
  },
}));

vi.mock("@/core/geospatial", () => ({
  spatialSearchService: {
    searchHybrid: vi.fn(),
  },
}));

const intent = {
  type: "business_search",
  query: "pizzaria",
  normalizedQuery: "pizzaria",
  confidence: 1,
  filters: { tags: [] },
  source: "fallback",
} as AIIntent;

const coordinates = { latitude: -12.9977, longitude: -38.4502 };

function spatialHit() {
  vi.mocked(spatialSearchService.searchHybrid).mockResolvedValue([
    {
      id: "biz-1",
      name: "Pizzaria Central",
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      distance_meters: 500,
    },
  ] as never);
  vi.mocked(BusinessService.getBusinessesByIds).mockResolvedValue([
    {
      id: "biz-1",
      name: "Pizzaria Central",
      category: "restaurante",
      description: null,
      logo: null,
      slug: null,
      geographic_path: null,
      is_premium: false,
      verified: false,
      rating: 4.5,
    },
  ] as never);
}

describe("busca IA espacial honra territoryFilter (onda297b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    spatialHit();
    vi.mocked(BusinessService.getBusinessesList).mockResolvedValue({
      businesses: [],
    } as never);
  });

  it("escopo group passa todos os location_ids ao espacial", async () => {
    const context: AIActionContext = {
      coordinates,
      territoryFilter: {
        scope: "group",
        location_ids: ["cidade-1", "bairro-1", "bairro-2"],
      },
      territoryLabel: "Salvador",
    };

    const { items } = await new SearchBusinessesActionHandler().execute(
      intent,
      context,
    );

    expect(spatialSearchService.searchHybrid).toHaveBeenCalledWith(
      expect.objectContaining({
        locationIds: ["cidade-1", "bairro-1", "bairro-2"],
      }),
    );
    expect(items).toHaveLength(1);
  });

  it("territoryFilter manda sobre locationId divergente", async () => {
    const context: AIActionContext = {
      coordinates,
      locationId: "bairro-antigo",
      territoryFilter: { scope: "location", location_id: "bairro-atual" },
    };

    await new SearchBusinessesActionHandler().execute(intent, context);

    expect(spatialSearchService.searchHybrid).toHaveBeenCalledWith(
      expect.objectContaining({ locationIds: ["bairro-atual"] }),
    );
  });

  it("group vazio não usa espacial sem escopo: cai no caminho servidor", async () => {
    const context: AIActionContext = {
      coordinates,
      territoryFilter: { scope: "group", location_ids: [] },
    };

    await new SearchBusinessesActionHandler().execute(intent, context);

    expect(spatialSearchService.searchHybrid).not.toHaveBeenCalled();
    expect(BusinessService.getBusinessesList).toHaveBeenCalledWith(
      expect.objectContaining({ filter: context.territoryFilter }),
    );
  });

  it("sem territoryFilter, locationId segue como escopo", async () => {
    const context: AIActionContext = {
      coordinates,
      locationId: "bairro-1",
    };

    await new SearchBusinessesActionHandler().execute(intent, context);

    expect(spatialSearchService.searchHybrid).toHaveBeenCalledWith(
      expect.objectContaining({ locationIds: ["bairro-1"] }),
    );
  });
});
