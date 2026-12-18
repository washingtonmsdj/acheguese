import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PlanStatusWidget } from "../components/PlanStatusWidget";
import GastronomyDashboardPage from "../pages/GastronomyDashboardPage";

const entitlementsState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const usageState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("@/core/billing/hooks/useEntitlements", () => ({
  useEntitlements: () => entitlementsState.current,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => usageState.current,
}));

// Cards irmãos fora do escopo; o PlanStatusWidget real fica (é o alvo).
vi.mock("../components", async () => {
  const actual = await vi.importActual<typeof import("../components/PlanStatusWidget")>(
    "../components/PlanStatusWidget",
  );
  return {
    MenuSummaryCard: () => <div data-testid="menu-summary-card" />,
    OperationalStatusCard: () => <div data-testid="operational-status-card" />,
    PlanStatusWidget: actual.PlanStatusWidget,
    QuickActionsCard: () => <div data-testid="quick-actions-card" />,
    UpgradePromptInline: () => <div data-testid="upgrade-prompt" />,
  };
});

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => ({
    businessId: "biz-1",
    businessDataId: "data-1",
  }),
}));

const entitlements = {
  planTier: "free",
  planName: "Free",
  maxMenuItems: 20,
  maxImages: 10,
};

describe("Onda 303A — uso do cardápio desconhecido ≠ 0 itens", () => {
  beforeEach(() => {
    entitlementsState.current = {
      entitlements,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      can: (key: string) => key === "canUseAdvancedCatalog",
      hasShortPremiumLink: false,
    };
    usageState.current = {
      data: undefined,
      isError: true,
      refetch: vi.fn(),
    };
  });

  it("widget com uso desconhecido (null) não afirma 0 / limite", () => {
    render(
      <MemoryRouter>
        <PlanStatusWidget
          businessId="biz-1"
          businessDataId="data-1"
          currentMenuItems={null}
          currentImages={null}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText("0 / 20")).not.toBeInTheDocument();
    expect(screen.queryByText("0 / 10")).not.toBeInTheDocument();
    expect(screen.getByText("— / 20")).toBeInTheDocument();
    expect(screen.getByText("— / 10")).toBeInTheDocument();
  });

  it("widget com uso conhecido mantém os números, inclusive zero real", () => {
    render(
      <MemoryRouter>
        <PlanStatusWidget
          businessId="biz-1"
          businessDataId="data-1"
          currentMenuItems={0}
          currentImages={3}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("0 / 20")).toBeInTheDocument();
    expect(screen.getByText("3 / 10")).toBeInTheDocument();
  });

  it("dashboard em erro de uso sem cache não passa 0 ao widget nem ao card", () => {
    render(
      <MemoryRouter>
        <GastronomyDashboardPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar o uso/i);
    expect(screen.queryByText("0 / 20")).not.toBeInTheDocument();
    expect(screen.getByText("— / 20")).toBeInTheDocument();
    // Card "Itens disponiveis": desconhecido, não zero.
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("dashboard com uso carregado mostra o número real", () => {
    usageState.current = {
      data: { currentMenuItems: 12, currentImages: 4, currentPromotions: 2 },
      isError: false,
      refetch: vi.fn(),
    };
    render(
      <MemoryRouter>
        <GastronomyDashboardPage />
      </MemoryRouter>,
    );
    expect(screen.getByText("12 / 20")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
  });
});
