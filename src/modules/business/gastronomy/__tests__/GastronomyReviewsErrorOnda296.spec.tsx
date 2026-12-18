import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewsSection } from "../components/ReviewsSection";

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

function baseManager(overrides: Record<string, unknown> = {}) {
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

describe("ReviewsSection erro != vazio (onda 296A)", () => {
  beforeEach(() => {
    mocks.manager = baseManager();
  });

  it("erro nas estatisticas nao vira 'seja o primeiro a avaliar'", () => {
    const refetchStats = vi.fn();
    const refetchReviews = vi.fn();
    mocks.manager = baseManager({
      stats: undefined,
      isStatsError: true,
      isReviewsError: true,
      refetchStats,
      refetchReviews,
    });

    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(
      screen.getByText(/não foi possível carregar as avaliações/i),
    ).toBeTruthy();
    expect(screen.queryByText(/seja o primeiro/i)).toBeNull();
    expect(screen.queryByText(/nenhuma avaliação ainda/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetchStats).toHaveBeenCalledTimes(1);
    expect(refetchReviews).toHaveBeenCalledTimes(1);
  });

  it("erro na lista com total real nao vira 'nenhuma avaliacao'", () => {
    mocks.manager = baseManager({
      stats: { total: 3, average: 4.5, distribution: { 5: 3 } },
      isReviewsError: true,
    });

    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(screen.getAllByText(/3 avaliações/).length).toBeGreaterThan(0);
    expect(
      screen.getByText(/não foi possível carregar as avaliações/i),
    ).toBeTruthy();
    expect(screen.queryByText(/nenhuma avaliação ainda/i)).toBeNull();
  });

  it("lista truncada declara quantas de quantas esta mostrando", () => {
    mocks.manager = baseManager({
      stats: { total: 25, average: 4.8, distribution: { 5: 25 } },
      reviews: [{ id: "r1" }, { id: "r2" }],
    });

    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(screen.getByText(/mostrando 2 de 25 avaliações/i)).toBeTruthy();
  });

  it("vazio real continua convidando a primeira avaliacao", () => {
    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(screen.getByText(/seja o primeiro a avaliar/i)).toBeTruthy();
    expect(screen.getByText(/nenhuma avaliação ainda/i)).toBeTruthy();
  });
});
