import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 285A: ReviewQueryService.getBusinessReviews paginava com
 * fetchLimit = min(limit + offset, 100) + slice — offset >= 100
 * retornava [] mesmo com avaliações existentes (vazio falso) e
 * offset+limit > 100 retornava página curta silenciosa.
 * Agora limit/offset vão direto ao SSOT (range no banco).
 */

const getReviewsForProfile = vi.fn();

vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {
    getReviewsForProfile: (...args: unknown[]) => getReviewsForProfile(...args),
    getReviewStats: vi.fn(),
  },
}));
vi.mock("@/core/business/services/BusinessReviewService", () => ({
  BusinessReviewService: {},
}));
vi.mock("@/core/reviews/services/ReviewEngagementService", () => ({
  ReviewEngagementService: {},
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

import { ReviewQueryService } from "../gastronomy.review.queries";

function review(id: string) {
  return {
    id,
    reviewer_profile_id: "user-1",
    reviewer_profile: { name: "Ana", avatar_url: null },
    rating: 4,
    comment: "bom",
    photos: [],
    business_response: null,
    business_response_at: null,
    order_id: null,
    helpful_count: 0,
    not_helpful_count: 0,
    created_at: "2026-12-01T00:00:00Z",
  };
}

describe("getBusinessReviews pagination onda285a", () => {
  beforeEach(() => {
    getReviewsForProfile.mockReset();
    getReviewsForProfile.mockResolvedValue([review("r141")]);
  });

  it("offset 140 é repassado ao SSOT em vez de virar vazio", async () => {
    const page = await ReviewQueryService.getBusinessReviews({
      businessProfileId: "biz-1",
      limit: 20,
      offset: 140,
    });
    expect(getReviewsForProfile).toHaveBeenCalledWith("biz-1", "business", 20, 140);
    expect(page.map((r) => r.id)).toEqual(["r141"]);
  });

  it("erro do SSOT propaga (erro != sem avaliações)", async () => {
    getReviewsForProfile.mockRejectedValue(new Error("down"));
    await expect(
      ReviewQueryService.getBusinessReviews({ businessProfileId: "biz-1" }),
    ).rejects.toThrow("down");
  });
});
