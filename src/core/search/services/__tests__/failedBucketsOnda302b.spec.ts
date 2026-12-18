import { beforeEach, describe, expect, it, vi } from "vitest";

import { SearchService } from "../SearchService";

const mocks = vi.hoisted(() => ({
  getBusinessesList: vi.fn(),
  searchPublicPosts: vi.fn(),
  listActiveByCommunity: vi.fn(),
}));

vi.mock("@/core/business", () => ({
  BusinessService: { getBusinessesList: mocks.getBusinessesList },
}));
vi.mock("@/core/posts/services", () => ({
  searchPublicPosts: mocks.searchPublicPosts,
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

const post = {
  id: "post-1",
  title: "Pizza no bairro",
  content: "Recomendação",
  created_at: "2026-12-18T00:00:00.000Z",
};

describe("SearchService failed buckets (onda 302B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getBusinessesList.mockResolvedValue({ businesses: [] });
    mocks.searchPublicPosts.mockResolvedValue([post]);
    mocks.listActiveByCommunity.mockResolvedValue([]);
  });

  it("sinaliza bucket que falhou sem descartar os saudáveis", async () => {
    mocks.getBusinessesList.mockRejectedValueOnce(
      new Error("business unavailable"),
    );

    const result = await SearchService.search(
      "pizza",
      { category: "all" },
      { providerBuckets: ["businesses", "posts"] },
    );

    expect(result.failedBuckets).toEqual(["businesses"]);
    expect(result.total).toBe(1);
    expect(result.posts).toHaveLength(1);
  });

  it("todos os buckets falhando é erro, nunca vazio", async () => {
    mocks.getBusinessesList.mockRejectedValueOnce(
      new Error("business unavailable"),
    );

    await expect(
      SearchService.search(
        "pizza",
        { category: "businesses" },
        { providerBuckets: ["businesses"] },
      ),
    ).rejects.toThrow("business unavailable");
  });

  it("falha ao resolver vínculos da comunidade propaga sem buscar sem escopo", async () => {
    mocks.listActiveByCommunity.mockRejectedValueOnce(
      new Error("links unavailable"),
    );

    await expect(
      SearchService.search(
        "pizza",
        { category: "businesses", communityId: "community-1" },
        { providerBuckets: ["businesses"] },
      ),
    ).rejects.toThrow("links unavailable");
    expect(mocks.getBusinessesList).not.toHaveBeenCalled();
  });

  it("busca saudável não sinaliza falha", async () => {
    const result = await SearchService.search(
      "pizza",
      { category: "all" },
      { providerBuckets: ["businesses", "posts"] },
    );

    expect(result.failedBuckets).toEqual([]);
    expect(result.total).toBe(1);
  });
});
