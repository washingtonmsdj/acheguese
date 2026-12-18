import { beforeEach, describe, expect, it, vi } from "vitest";

import { SearchService } from "../SearchService";

const mocks = vi.hoisted(() => ({
  searchPublicCommunities: vi.fn(),
  listActiveByCommunity: vi.fn(),
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: vi.fn(() => null) },
}));

vi.mock(
  "@/core/community-experience/services/CommunityExperienceService",
  () => ({
    CommunityExperienceService: {
      searchPublicCommunities: mocks.searchPublicCommunities,
    },
  }),
);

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

function community(
  id: string,
  territoryId: string,
  cityId: string | null = "city-salvador",
) {
  return {
    id,
    name: `Comunidade ${id}`,
    slug: id,
    city_id: cityId,
    territory_type: "neighborhood",
    territory_id: territoryId,
    status: "active",
    headline: null,
    description: null,
    is_featured: false,
    sort_order: 1,
  };
}

const BUCKETS = ["communities"] as const;

describe("onda294b comunidades honra territoryFilter/communityId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listActiveByCommunity.mockResolvedValue([]);
  });

  it("exclui comunidade fora do território (location) e inclui a do bairro e a da cidade", async () => {
    mocks.searchPublicCommunities.mockResolvedValue([
      community("pituba", "loc-pituba"),
      community("itapua", "loc-itapua"),
      community("salvador", "city-salvador"),
    ]);

    const result = await SearchService.search(
      "comunidade",
      {
        category: "communities",
        territoryFilter: { scope: "location", location_id: "loc-pituba" },
      },
      { providerBuckets: BUCKETS },
    );

    expect(result.communities.map((item) => item.id)).toEqual(["pituba"]);
    expect(result.total).toBe(1);

    // Escopo cidade inclui comunidades de bairro daquela cidade (city_id).
    const cityResult = await SearchService.search(
      "comunidade",
      {
        category: "communities",
        territoryFilter: { scope: "location", location_id: "city-salvador" },
      },
      { providerBuckets: BUCKETS },
    );
    expect(cityResult.communities.map((item) => item.id)).toEqual([
      "pituba",
      "itapua",
      "salvador",
    ]);
  });

  it("honra scope group (descendentes) e acha match além das 12 primeiras via pool", async () => {
    const fora = Array.from({ length: 15 }, (_, index) =>
      community(`fora-${index}`, "loc-itapua"),
    );
    mocks.searchPublicCommunities.mockImplementation(
      async (_query: string, limit: number) =>
        [...fora, community("pituba", "loc-pituba")].slice(0, limit),
    );

    const result = await SearchService.search(
      "comunidade",
      {
        category: "communities",
        territoryFilter: {
          scope: "group",
          location_ids: ["loc-pituba", "loc-amaralina"],
        },
      },
      { providerBuckets: BUCKETS },
    );

    expect(mocks.searchPublicCommunities).toHaveBeenCalledWith(
      "comunidade",
      100,
    );
    expect(result.communities.map((item) => item.id)).toEqual(["pituba"]);
  });

  it("communityId acha a comunidade-alvo além das 12 primeiras", async () => {
    const outras = Array.from({ length: 15 }, (_, index) =>
      community(`outra-${index}`, "loc-itapua"),
    );
    mocks.searchPublicCommunities.mockImplementation(
      async (_query: string, limit: number) =>
        [...outras, community("alvo", "loc-pituba")].slice(0, limit),
    );

    const result = await SearchService.search(
      "comunidade",
      { category: "communities", communityId: "alvo" },
      { providerBuckets: BUCKETS },
    );

    expect(result.communities.map((item) => item.id)).toEqual(["alvo"]);
  });

  it("sem escopo mantém limite 12 (+1 sentinela) e não filtra", async () => {
    mocks.searchPublicCommunities.mockResolvedValue([
      community("pituba", "loc-pituba"),
      community("itapua", "loc-itapua"),
    ]);

    const result = await SearchService.search(
      "comunidade",
      { category: "communities" },
      { providerBuckets: BUCKETS },
    );

    expect(mocks.searchPublicCommunities).toHaveBeenCalledWith(
      "comunidade",
      13,
    );
    expect(result.communities.map((item) => item.id)).toEqual([
      "pituba",
      "itapua",
    ]);
  });
});
