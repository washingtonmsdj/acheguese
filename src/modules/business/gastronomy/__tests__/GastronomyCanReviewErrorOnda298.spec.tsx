import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewsSection } from "../components/ReviewsSection";
import { ReviewQueryService } from "@/core/business/services/gastronomy.review.queries";
import { BusinessReviewService } from "@/core/business/services/BusinessReviewService";

const mocks = vi.hoisted(() => ({
  manager: {} as Record<string, unknown>,
}));

vi.mock("../hooks/useGastronomyReviews", () => ({
  useReviewsManager: () => mocks.manager,
  useUserReviewVote: () => ({ data: null }),
}));

vi.mock("../components/ReviewCard", () => ({
  ReviewCard: ({ review }: { review: { id: string } }) => (
    <div>review-{review.id}</div>
  ),
}));

vi.mock("../components/ReviewForm", () => ({
  ReviewForm: () => <div>review-form</div>,
}));

vi.mock("@/core/business/services/BusinessReviewService", () => ({
  BusinessReviewService: { canUserReviewBusiness: vi.fn() },
}));

vi.mock("@/core/reviews/services/ReviewEngagementService", () => ({
  ReviewEngagementService: {},
}));

vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {},
}));

function baseManager(overrides: Record<string, unknown> = {}) {
  return {
    reviews: [],
    stats: { total: 2, average: 4.5, distribution: { 5: 1, 4: 1 } },
    canReview: false,
    isCanReviewError: false,
    refetchCanReview: vi.fn(),
    isLoadingReviews: false,
    isLoadingStats: false,
    createReview: vi.fn(),
    deleteReview: vi.fn(),
    reportReview: vi.fn(),
    voteReview: vi.fn(),
    isCreating: false,
    user: { id: "u1" },
    activeProfile: { id: "p1" },
    ...overrides,
  };
}

describe("canReview erro != nao elegivel (onda 298A)", () => {
  beforeEach(() => {
    mocks.manager = baseManager();
    vi.mocked(BusinessReviewService.canUserReviewBusiness).mockReset();
  });

  it("servico propaga falha da verificacao em vez de retornar false", async () => {
    vi.mocked(BusinessReviewService.canUserReviewBusiness).mockRejectedValue(
      new Error("broker down"),
    );

    await expect(
      ReviewQueryService.canUserReviewBusiness({
        userId: "u1",
        businessProfileId: "bp-1",
      }),
    ).rejects.toThrow("broker down");
  });

  it("servico mantem false legitimo de nao elegivel", async () => {
    vi.mocked(BusinessReviewService.canUserReviewBusiness).mockResolvedValue(
      false,
    );

    await expect(
      ReviewQueryService.canUserReviewBusiness({
        userId: "u1",
        businessProfileId: "bp-1",
      }),
    ).resolves.toBe(false);
  });

  it("erro na verificacao mostra aviso com retry, sem botao Avaliar", () => {
    const refetchCanReview = vi.fn();
    mocks.manager = baseManager({ isCanReviewError: true, refetchCanReview });

    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(
      screen.getByText(/não foi possível verificar se você pode avaliar/i),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^avaliar$/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetchCanReview).toHaveBeenCalledTimes(1);
  });

  it("nao elegivel sem erro nao mostra aviso de falha", () => {
    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(
      screen.queryByText(/não foi possível verificar se você pode avaliar/i),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /^avaliar$/i })).toBeNull();
  });

  it("elegivel continua vendo o botao Avaliar", () => {
    mocks.manager = baseManager({ canReview: true });

    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(screen.getByRole("button", { name: /^avaliar$/i })).toBeTruthy();
  });
});
