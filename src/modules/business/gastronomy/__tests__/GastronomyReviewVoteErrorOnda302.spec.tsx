import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewsSection } from "../components/ReviewsSection";
import { ReviewQueryService } from "@/core/business/services/gastronomy.review.queries";
import { ReviewEngagementService } from "@/core/reviews/services/ReviewEngagementService";

const mocks = vi.hoisted(() => ({
  manager: {} as Record<string, unknown>,
  voteState: {} as Record<string, unknown>,
}));

vi.mock("../hooks/useGastronomyReviews", () => ({
  useReviewsManager: () => mocks.manager,
  useUserReviewVote: () => mocks.voteState,
}));

vi.mock("../components/ReviewForm", () => ({
  ReviewForm: () => <div>review-form</div>,
}));

vi.mock("@/core/business/services/BusinessReviewService", () => ({
  BusinessReviewService: {},
}));

vi.mock("@/core/reviews/services/ReviewEngagementService", () => ({
  ReviewEngagementService: { getCurrentHelpfulness: vi.fn() },
}));

vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {},
}));

const review = {
  id: "r1",
  reviewer_profile_id: "p2",
  reviewer_name: "Ana",
  reviewer_avatar: null,
  rating: 5,
  comment: "Otimo",
  photos: [],
  business_response: null,
  business_response_at: null,
  order_id: null,
  helpful_count: 3,
  not_helpful_count: 1,
  created_at: new Date().toISOString(),
  is_verified: false,
};

function baseManager() {
  return {
    reviews: [review],
    stats: { total: 1, average: 5, distribution: { 5: 1 } },
    canReview: false,
    isLoadingReviews: false,
    isLoadingStats: false,
    createReview: vi.fn(),
    deleteReview: vi.fn(),
    reportReview: vi.fn(),
    voteReview: vi.fn(),
    isCreating: false,
    user: { id: "u1" },
    activeProfile: { id: "p1" },
  };
}

describe("voto em avaliacao: erro/carregando != sem voto (onda 302A)", () => {
  beforeEach(() => {
    mocks.manager = baseManager();
    mocks.voteState = { data: null, isError: false, isLoading: false, refetch: vi.fn() };
    vi.mocked(ReviewEngagementService.getCurrentHelpfulness).mockReset();
  });

  it("servico propaga falha de leitura do voto em vez de retornar null", async () => {
    vi.mocked(ReviewEngagementService.getCurrentHelpfulness).mockRejectedValue(
      new Error("broker down"),
    );

    await expect(
      ReviewQueryService.getUserReviewVote({ reviewId: "r1", voterProfileId: "p1" }),
    ).rejects.toThrow("broker down");
  });

  it("servico mantem null legitimo de quem nao votou", async () => {
    vi.mocked(ReviewEngagementService.getCurrentHelpfulness).mockResolvedValue(null);

    await expect(
      ReviewQueryService.getUserReviewVote({ reviewId: "r1", voterProfileId: "p1" }),
    ).resolves.toBeNull();
  });

  it("erro ao ler o voto avisa, oferece retry e nao deixa votar as cegas", () => {
    const refetch = vi.fn();
    mocks.voteState = { data: undefined, isError: true, isLoading: false, refetch };

    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(screen.getByText(/não foi possível verificar seu voto/i)).toBeTruthy();
    expect(
      (screen.getByLabelText("Marcar avaliação como útil") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByLabelText("Marcar avaliação como não útil") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("enquanto o voto carrega, botoes ficam desabilitados sem afirmar sem voto", () => {
    mocks.voteState = { data: undefined, isError: false, isLoading: true, refetch: vi.fn() };

    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    expect(
      (screen.getByLabelText("Marcar avaliação como útil") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.queryByText(/não foi possível verificar seu voto/i)).toBeNull();
  });

  it("voto conhecido segue marcado e votavel", () => {
    mocks.voteState = { data: true, isError: false, isLoading: false, refetch: vi.fn() };

    render(<ReviewsSection businessProfileId="bp-1" businessName="Casa" />);

    const useful = screen.getByLabelText("Marcar avaliação como útil") as HTMLButtonElement;
    expect(useful.disabled).toBe(false);
    expect(useful.getAttribute("aria-pressed")).toBe("true");
  });
});
