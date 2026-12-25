import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  businessDataId: "biz-a",
  updatePlan: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => ({
    businessId: state.businessDataId,
    businessDataId: state.businessDataId,
    business: { profile_id: `profile-${state.businessDataId}` },
    planTier: "free",
    entitlements: {},
    isGastronomyActive: false,
  }),
}));

vi.mock("@/core/billing", () => ({
  BusinessSubscriptionService: { updatePlan: state.updatePlan },
  PlanTier: { FREE: "free", PRO: "pro", DELIVERY: "delivery" },
}));

vi.mock("@/core/billing/hooks/useBillingPlans", () => ({
  useBillingPlans: () => ({
    data: [
      {
        id: "plan-pro",
        code: "pro",
        name: "Pro",
        priceDisplay: "R$ 49",
        description: null,
        features: [],
      },
    ],
    isLoading: false,
  }),
}));

vi.mock("@/core/business/hooks/useDashboardAccess", () => ({
  useDashboardAccess: () => ({
    permissions: { role: "owner" },
    loading: false,
  }),
}));

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

import BusinessPlansPage from "./BusinessPlansPage";

function renderPlans() {
  const view = () => (
    <MemoryRouter>
      <BusinessPlansPage />
    </MemoryRouter>
  );
  const result = render(view());
  return { ...result, rerenderAs: () => result.rerender(view()) };
}

describe("BusinessPlansPage troca de plano (onda 323A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.businessDataId = "biz-a";
  });

  it("checkout da empresa A nao bloqueia os planos da B nem anuncia erro nela", async () => {
    let resolveUpdate!: (value: { data: null; error: string }) => void;
    state.updatePlan.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve;
        }),
    );
    const { rerenderAs } = renderPlans();

    fireEvent.click(screen.getByRole("button", { name: /Escolher plano/ }));
    expect(state.updatePlan).toHaveBeenCalledWith("biz-a", "pro");

    // A shell troca de empresa sem remontar a tela.
    state.businessDataId = "biz-b";
    rerenderAs();

    // O pendente e da A: o botao da B nao nasce desabilitado nem "Abrindo...".
    const buttonB = screen.getByRole("button", { name: /Escolher plano/ });
    expect(buttonB).not.toBeDisabled();

    await act(async () => {
      resolveUpdate({ data: null, error: "falha" });
    });

    // O erro da A nao e atribuido a B.
    expect(toastError).not.toHaveBeenCalled();
  });

  it("conclusao da A apos troca nao limpa o pendente iniciado na B", async () => {
    const resolvers: Array<(value: { data: null; error: string | null }) => void> = [];
    state.updatePlan.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { rerenderAs } = renderPlans();

    fireEvent.click(screen.getByRole("button", { name: /Escolher plano/ }));

    state.businessDataId = "biz-b";
    rerenderAs();
    fireEvent.click(screen.getByRole("button", { name: /Escolher plano/ }));
    expect(state.updatePlan).toHaveBeenLastCalledWith("biz-b", "pro");
    expect(screen.getByRole("button", { name: /Abrindo/ })).toBeDisabled();

    // A conclui (com erro) depois: nao pode liberar o botao da B em voo.
    await act(async () => {
      resolvers[0]({ data: null, error: "falha" });
    });
    expect(screen.getByRole("button", { name: /Abrindo/ })).toBeDisabled();
    expect(toastError).not.toHaveBeenCalled();

    await act(async () => {
      resolvers[1]({ data: null, error: null });
    });
    expect(screen.getByRole("button", { name: /Escolher plano/ })).not.toBeDisabled();
  });

  it("sem troca de empresa, erro e anunciado e o botao volta", async () => {
    state.updatePlan.mockResolvedValue({ data: null, error: "falha" });
    renderPlans();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Escolher plano/ }));
    });

    expect(state.updatePlan).toHaveBeenCalledWith("biz-a", "pro");
    expect(toastError).toHaveBeenCalledWith(
      "Nao foi possivel iniciar a alteracao do plano.",
    );
    expect(screen.getByRole("button", { name: /Escolher plano/ })).not.toBeDisabled();
  });
});
