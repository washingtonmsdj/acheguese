import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const canUserReviewBusiness = vi.fn();

vi.mock("@/core/business/services/gastronomy.review.queries", () => ({
  ReviewQueryService: {
    canUserReviewBusiness: (...args: unknown[]) =>
      canUserReviewBusiness(...args),
    createReview: vi.fn(),
  },
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    activeProfile: { id: "profile-1" },
    profiles: [{ id: "profile-1" }],
  }),
}));

vi.mock("../components/ReviewForm", () => ({
  ReviewForm: () => <div>formulario-avaliacao</div>,
}));

import { OrderPublicReviewPanel } from "../components/orders/OrderPublicReviewPanel";
import type { OrderWithItems } from "../services/OrderService";

const order = {
  id: "order-1",
  customer_id: "profile-1",
  merchant_profile_id: "biz-1",
  status: "delivered",
} as unknown as OrderWithItems;

describe("OrderPublicReviewPanel erro != ja avaliou onda287a", () => {
  beforeEach(() => {
    canUserReviewBusiness.mockReset();
  });

  it("erro da checagem mostra erro+retry, sem afirmar ja avaliou", async () => {
    canUserReviewBusiness.mockRejectedValue(new Error("broker down"));
    render(<OrderPublicReviewPanel order={order} />);
    expect(
      await screen.findByText(
        "Não foi possível verificar se você pode avaliar esta loja.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Você já avaliou esta loja/)).toBeNull();
    expect(screen.getByText("Tentar novamente")).toBeTruthy();
  });

  it("retry apos erro libera formulario quando elegivel", async () => {
    canUserReviewBusiness
      .mockRejectedValueOnce(new Error("broker down"))
      .mockResolvedValueOnce(true);
    render(<OrderPublicReviewPanel order={order} />);
    fireEvent.click(await screen.findByText("Tentar novamente"));
    await waitFor(() =>
      expect(screen.getByText("formulario-avaliacao")).toBeTruthy(),
    );
  });

  it("inelegibilidade real continua afirmando ja avaliou/inelegivel", async () => {
    canUserReviewBusiness.mockResolvedValue(false);
    render(<OrderPublicReviewPanel order={order} />);
    expect(
      await screen.findByText(/Você já avaliou esta loja/),
    ).toBeTruthy();
    expect(screen.queryByText("Tentar novamente")).toBeNull();
  });
});
