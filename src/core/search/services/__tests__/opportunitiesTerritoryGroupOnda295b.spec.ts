import { beforeEach, describe, expect, it, vi } from "vitest";

import { SearchService } from "../SearchService";

const mocks = vi.hoisted(() => ({
  listPublicOpportunityCards: vi.fn(),
  listActiveByCommunity: vi.fn(),
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: vi.fn(() => null) },
}));

vi.mock("@/core/work-opportunities", () => ({
  WorkOpportunitiesService: {
    listPublicOpportunityCards: mocks.listPublicOpportunityCards,
  },
}));

vi.mock(
  "@/core/community-experience/services/CommunityEntityLinkService",
  () => ({
    CommunityEntityLinkService: {
      listActiveByCommunity: mocks.listActiveByCommunity,
    },
  }),
);

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
  trackPerformance: vi.fn(),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

const card = {
  id: "opp-1",
  headline: "Preciso de eletricista",
  professional_category: "eletricista",
  opportunity_type: "hiring",
  territory_name: "Pituba",
  urgency: "normal",
  availability_notes: null,
  professional_id: null,
  professional_name: null,
  post_id: null,
  published_at: null,
  created_at: "2026-12-18T00:00:00.000Z",
};

async function searchOpportunities(
  territoryFilter:
    | { scope: "location"; location_id: string }
    | { scope: "group"; location_ids: string[] }
    | { scope: "none" }
    | undefined,
) {
  return SearchService.search(
    "eletricista",
    { category: "opportunities", territoryFilter },
    { providerBuckets: ["opportunities"] },
  );
}

describe("opportunities bucket territory scope (onda 295b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listPublicOpportunityCards.mockResolvedValue([card]);
    mocks.listActiveByCommunity.mockResolvedValue([]);
  });

  it("honra escopo group (cidade + descendentes) via territoryLocationIds", async () => {
    const result = await searchOpportunities({
      scope: "group",
      location_ids: ["city-salvador", "loc-pituba", "loc-barra"],
    });

    expect(mocks.listPublicOpportunityCards).toHaveBeenCalledWith(
      expect.objectContaining({
        search: "eletricista",
        territoryLocationIds: ["city-salvador", "loc-pituba", "loc-barra"],
      }),
    );
    expect(result.opportunities).toHaveLength(1);
  });

  it("mantém escopo location como territoryLocationId singular", async () => {
    await searchOpportunities({ scope: "location", location_id: "loc-pituba" });

    expect(mocks.listPublicOpportunityCards).toHaveBeenCalledWith(
      expect.objectContaining({ territoryLocationId: "loc-pituba" }),
    );
    expect(
      mocks.listPublicOpportunityCards.mock.calls[0][0],
    ).not.toHaveProperty("territoryLocationIds");
  });

  it("group vazio falha fechado: não chama serviço sem escopo", async () => {
    const result = await searchOpportunities({
      scope: "group",
      location_ids: [],
    });

    expect(mocks.listPublicOpportunityCards).not.toHaveBeenCalled();
    expect(result.opportunities).toEqual([]);
    expect(result.total).toBe(0);
  });

  it("sem território (none/ausente) segue sem filtro territorial", async () => {
    await searchOpportunities({ scope: "none" });
    await searchOpportunities(undefined);

    expect(mocks.listPublicOpportunityCards).toHaveBeenCalledTimes(2);
    for (const [args] of mocks.listPublicOpportunityCards.mock.calls) {
      expect(args).not.toHaveProperty("territoryLocationId");
      expect(args).not.toHaveProperty("territoryLocationIds");
    }
  });
});
