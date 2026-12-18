import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * Onda 285A: ReviewsSection tratava erro como vazio — falha de
 * stats virava "Seja o primeiro a avaliar" e falha da lista virava
 * "Nenhuma avaliação ainda". Erro agora tem estado próprio com retry,
 * e lista truncada declara "Mostrando X de Y" + carregar mais.
 */

const manager = vi.fn();

vi.mock("../hooks/useGastronomyReviews", () => ({
  useReviewsManager: () => manager(),
  useUserReviewVote: () => ({ data: null }),
}));
vi.mock("../components/ReviewCard", () => ({
  ReviewCard: ({ review }: { review: { id: string } }) => <div>{review.id}</div>,
}));
vi.mock("../components/ReviewForm", () => ({
  ReviewForm: () => <div>form</div>,
}));

import { ReviewsSection } from "../components/ReviewsSection";

function base(overrides: Record<string, unknown> = {}) {
  return {
    reviews: [],
    stats: { total: 0, average: 0, distribution: {} },
    canReview: false,
    isLoadingReviews: false,
    isLoadingStats: false,
    isReviewsError: false,
    isStatsError: false,
    refetchReviews: vi.fn(),
    refetchStats: vi.fn(),
    hasMoreReviews: false,
    isLoadingMoreReviews: false,
    isLoadMoreReviewsError: false,
    isCanReviewError: false,
    refetchCanReview: vi.fn(),
    isDeleting: false,
    loadMoreReviews: vi.fn(),
    createReview: vi.fn(),
    deleteReview: vi.fn(),
    reportReview: vi.fn(),
    voteReview: vi.fn(),
    isCreating: false,
    user: null,
    activeProfile: null,
    ...overrides,
  };
}

function review(id: string) {
  return { id, reviewer_profile_id: "user-1" };
}

describe("ReviewsSection erro != vazio onda285a", () => {
  it("erro da lista não afirma que não há avaliações", () => {
    manager.mockReturnValue(base({ isReviewsError: true }));
    render(<ReviewsSection businessProfileId="biz-1" businessName="Loja" />);
    expect(screen.getByText("Não foi possível carregar as avaliações")).toBeTruthy();
    expect(screen.queryByText("Nenhuma avaliação ainda")).toBeNull();
  });

  it("erro de stats não vira 'seja o primeiro a avaliar'", () => {
    manager.mockReturnValue(
      base({ isStatsError: true, stats: undefined, reviews: [review("r1")] }),
    );
    render(<ReviewsSection businessProfileId="biz-1" businessName="Loja" />);
    expect(screen.queryByText("Seja o primeiro a avaliar")).toBeNull();
    expect(
      screen.getByText("Não foi possível carregar as avaliações"),
    ).toBeTruthy();
  });

  it("vazio real continua vazio", () => {
    manager.mockReturnValue(base());
    render(<ReviewsSection businessProfileId="biz-1" businessName="Loja" />);
    expect(screen.getByText("Nenhuma avaliação ainda")).toBeTruthy();
  });

  it("lista truncada declara X de Y e oferece carregar mais", () => {
    manager.mockReturnValue(
      base({
        reviews: [review("r1"), review("r2")],
        stats: { total: 57, average: 4.5, distribution: { 5: 57 } },
        hasMoreReviews: true,
      }),
    );
    render(<ReviewsSection businessProfileId="biz-1" businessName="Loja" />);
    expect(screen.getByText("Mostrando 2 de 57 avaliações")).toBeTruthy();
    expect(screen.getByText("Carregar mais avaliações")).toBeTruthy();
  });
});
