import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  plans: {
    data: [] as unknown[],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  },
  access: {
    permissions: { role: "owner" } as { role?: string },
    loading: false,
    error: null as string | null,
    refetch: vi.fn(),
  },
}));

vi.mock("react-router-dom", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a>,
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => ({
    businessId: "profile-1",
    businessDataId: "business-1",
    business: { profile_id: "profile-1" },
    planTier: "free",
    entitlements: {
      canUseAdvancedCatalog: false,
      canUsePromotions: false,
      canUseInternalOrders: false,
      canReceiveInternalOrders: false,
      canManageOrderStatus: false,
      canUseOrdersPanel: false,
      canUseDeliveryRequests: false,
      canUseMotoboyNetwork: false,
      canUseDeliveryTracking: false,
      canUseBasicAnalytics: false,
      canUseAdvancedAnalytics: false,
    },
    isGastronomyActive: false,
  }),
}));

vi.mock("@/core/billing", () => ({
  BusinessSubscriptionService: { updatePlan: vi.fn() },
  PlanTier: { FREE: "free", PRO: "pro", DELIVERY: "delivery" },
}));

vi.mock("@/core/billing/hooks/useBillingPlans", () => ({
  useBillingPlans: () => mocks.plans,
}));

vi.mock("@/app/config/launchScope", () => ({
  isLaunchSurfaceEnabled: () => false,
}));

vi.mock("@/core/business/hooks/useDashboardAccess", () => ({
  useDashboardAccess: () => mocks.access,
}));

import BusinessPlansPage from "../BusinessPlansPage";

describe("BusinessPlansPage read truthfulness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.plans = { data: [], isLoading: false, isError: false, refetch: vi.fn() };
    mocks.access = {
      permissions: { role: "owner" },
      loading: false,
      error: null,
      refetch: vi.fn(),
    };
  });

  it("erro ao carregar planos nao vira 'nenhum plano disponivel' e oferece retry", () => {
    mocks.plans.isError = true;
    render(<BusinessPlansPage />);

    expect(
      screen.getByText(/Não foi possível carregar os planos/),
    ).toBeVisible();
    expect(
      screen.queryByText(/Nenhum plano Business publicado/),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(mocks.plans.refetch).toHaveBeenCalledTimes(1);
  });

  it("vazio real (sem erro) continua afirmando que nao ha plano publicado", () => {
    render(<BusinessPlansPage />);

    expect(screen.getByText(/Nenhum plano Business publicado/)).toBeVisible();
    expect(
      screen.queryByText(/Não foi possível carregar os planos/),
    ).not.toBeInTheDocument();
  });

  it("erro ao verificar permissao nao afirma 'somente o Proprietario' e oferece retry", () => {
    mocks.access.permissions = {};
    mocks.access.error = "Identity service unavailable";
    render(<BusinessPlansPage />);

    expect(
      screen.getByText(/Não foi possível verificar sua permissão/),
    ).toBeVisible();
    expect(
      screen.queryByText("Somente o Proprietario pode alterar a assinatura"),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Verificar novamente" }),
    );
    expect(mocks.access.refetch).toHaveBeenCalledTimes(1);
  });

  it("gestor sem papel owner (sem erro) continua vendo o aviso de proprietario", () => {
    mocks.access.permissions = { role: "manager" };
    render(<BusinessPlansPage />);

    expect(
      screen.getByText("Somente o Proprietario pode alterar a assinatura"),
    ).toBeVisible();
    expect(
      screen.queryByText(/Não foi possível verificar sua permissão/),
    ).not.toBeInTheDocument();
  });
});
