import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ReviewQueryService } from "@/core/business/services/gastronomy.review.queries";
import { ReviewsService } from "@/core/reviews/services/ReviewsService";
import { getReviewsForProfile } from "@/core/reviews/services/reviews.queries";
import { ReviewsSection } from "../components/ReviewsSection";

const TOTAL = 125;

function fakeReview(index: number) {
  return {
    id: `r${index}`,
    reviewer_profile_id: `p${index}`,
    reviewer_profile: { name: `Pessoa ${index}`, avatar_url: null },
    rating: 5,
    comment: "Bom",
    photos: [],
    business_response: null,
    business_response_at: null,
    order_id: null,
    helpful_count: 0,
    not_helpful_count: 0,
    created_at: "2026-12-01T00:00:00.000Z",
  };
}

const supabaseChain = vi.hoisted(() => {
  const calls = { range: [] as Array<[number, number]>, limit: [] as number[] };
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order"]) {
    chain[method] = () => chain;
  }
  chain.range = (from: number, to: number) => {
    calls.range.push([from, to]);
    return Promise.resolve({ data: [], error: null });
  };
  chain.limit = (value: number) => {
    calls.limit.push(value);
    return Promise.resolve({ data: [], error: null });
  };
  return { calls, chain };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => supabaseChain.chain },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {
    getReviewsForProfile: vi.fn(),
    getReviewStats: vi.fn(),
  },
}));

vi.mock("@/core/business/services/BusinessReviewService", () => ({
  BusinessReviewService: { canUserReviewBusiness: vi.fn() },
}));

vi.mock("@/core/reviews/services/ReviewEngagementService", () => ({
  ReviewEngagementService: {},
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: null, activeProfile: null }),
}));

vi.mock("../components/ReviewCard", () => ({
  ReviewCard: ({ review }: { review: { id: string } }) => (
    <div>review-{review.id}</div>
  ),
}));

vi.mock("../components/ReviewForm", () => ({
  ReviewForm: () => <div>review-form</div>,
}));

describe("paginacao real de avaliacoes (onda 299A)", () => {
  beforeEach(() => {
    supabaseChain.calls.range.length = 0;
    supabaseChain.calls.limit.length = 0;
    vi.mocked(ReviewsService.getReviewsForProfile).mockReset();
    vi.mocked(ReviewsService.getReviewsForProfile).mockImplementation(
      async (
        _profileId: string,
        _type: string,
        limit = 50,
        offset = 0,
      ) =>
        Array.from({ length: TOTAL }, (_, index) => fakeReview(index)).slice(
          offset,
          offset + limit,
        ) as never,
    );
    vi.mocked(ReviewsService.getReviewStats).mockResolvedValue({
      total: TOTAL,
      average: 5,
      distribution: { 5: TOTAL },
    } as never);
  });

  it("SSOT de reviews le a faixa pedida com range, nao so o topo", async () => {
    await getReviewsForProfile("bp-1", "business", 20, 100);

    expect(supabaseChain.calls.range).toEqual([[100, 119]]);
    expect(supabaseChain.calls.limit).toEqual([]);
  });

  it("servico gastro alcanca avaliacoes alem das 100 primeiras", async () => {
    const page = await ReviewQueryService.getBusinessReviews({
      businessProfileId: "bp-1",
      limit: 20,
      offset: 100,
    });

    expect(page.map((review) => review.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => `r${100 + index}`),
    );
    expect(ReviewsService.getReviewsForProfile).toHaveBeenCalledWith(
      "bp-1",
      "business",
      20,
      100,
    );
  });

  it("detalhe publico carrega as proximas avaliacoes sob demanda", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <ReviewsSection businessProfileId="bp-1" businessName="Casa" />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("review-r0")).toBeTruthy();
    expect(screen.queryByText("review-r20")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: /carregar mais avaliações/i }),
    );
    expect(await screen.findByText("review-r20")).toBeTruthy();
    expect(screen.getByText("review-r0")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /carregar mais avaliações/i }),
    );
    expect(await screen.findByText("review-r40")).toBeTruthy();
    expect(ReviewsService.getReviewsForProfile).toHaveBeenCalledWith(
      "bp-1",
      "business",
      20,
      40,
    );
  });
});
