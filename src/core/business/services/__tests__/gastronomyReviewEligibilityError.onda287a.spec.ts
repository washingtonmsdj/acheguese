import { beforeEach, describe, expect, it, vi } from "vitest";

const canUserReviewBusiness = vi.fn();
const getCurrentHelpfulness = vi.fn();

vi.mock("@/core/business/services/BusinessReviewService", () => ({
  BusinessReviewService: {
    canUserReviewBusiness: (...args: unknown[]) =>
      canUserReviewBusiness(...args),
  },
}));

vi.mock("@/core/reviews/services/ReviewEngagementService", () => ({
  ReviewEngagementService: {
    getCurrentHelpfulness: (...args: unknown[]) =>
      getCurrentHelpfulness(...args),
  },
}));

vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {},
}));

import { ReviewQueryService } from "../gastronomy.review.queries";

describe("ReviewQueryService erro != inelegivel/sem voto onda287a", () => {
  beforeEach(() => {
    canUserReviewBusiness.mockReset();
    getCurrentHelpfulness.mockReset();
  });

  it("canUserReviewBusiness propaga erro em vez de devolver false", async () => {
    canUserReviewBusiness.mockRejectedValue(new Error("broker down"));
    await expect(
      ReviewQueryService.canUserReviewBusiness({
        userId: "user-1",
        businessProfileId: "biz-1",
        reviewerProfileId: "profile-1",
      }),
    ).rejects.toThrow("broker down");
  });

  it("canUserReviewBusiness devolve false real de inelegibilidade", async () => {
    canUserReviewBusiness.mockResolvedValue(false);
    await expect(
      ReviewQueryService.canUserReviewBusiness({
        userId: "user-1",
        businessProfileId: "biz-1",
      }),
    ).resolves.toBe(false);
  });

  it("getUserReviewVote propaga erro em vez de devolver null", async () => {
    getCurrentHelpfulness.mockRejectedValue(new Error("rpc down"));
    await expect(
      ReviewQueryService.getUserReviewVote({
        reviewId: "review-1",
        voterProfileId: "profile-1",
      }),
    ).rejects.toThrow("rpc down");
  });

  it("getUserReviewVote devolve null real de sem voto", async () => {
    getCurrentHelpfulness.mockResolvedValue(null);
    await expect(
      ReviewQueryService.getUserReviewVote({
        reviewId: "review-1",
        voterProfileId: "profile-1",
      }),
    ).resolves.toBeNull();
  });
});
