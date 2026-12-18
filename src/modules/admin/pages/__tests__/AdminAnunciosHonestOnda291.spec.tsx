import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryState = {
  data: unknown;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: ReturnType<typeof vi.fn>;
};

const mocks = vi.hoisted(() => ({
  stats: null as QueryState | null,
  campaigns: null as QueryState | null,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) =>
    queryKey[0] === "admin-ad-campaign-stats" ? mocks.stats : mocks.campaigns,
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

vi.mock("@/modules/admin/hooks/useAdminGuard", () => ({
  useAdminGuard: () => ({ canModerate: true, isChecking: false }),
}));

vi.mock("@/core/business/promotions", () => ({
  AD_CAMPAIGN_STATUS: { ACTIVE: "active", PAUSED: "paused", ENDED: "ended" },
  AdCampaignAdminService: {
    getStats: vi.fn(),
    listCampaigns: vi.fn(),
    updateCampaignState: vi.fn(),
  },
}));

import AdminAnuncios from "../AdminAnuncios";

function okState(data: unknown): QueryState {
  return { data, isLoading: false, isError: false, error: null, refetch: vi.fn() };
}

function errorState(message: string): QueryState {
  return {
    data: undefined,
    isLoading: false,
    isError: true,
    error: new Error(message),
    refetch: vi.fn(),
  };
}

const emptyList = { data: [], count: 0, page: 1, limit: 20, totalPages: 0 };
const zeroStats = {
  total: 0,
  pendingReview: 0,
  approved: 0,
  rejected: 0,
  active: 0,
  awaitingBilling: 0,
  paidOrAuthorized: 0,
  plannedBudget: 0,
  spentBudget: 0,
  invalidBudgetRows: 0,
};

describe("AdminAnuncios honestidade de erro (onda 291)", () => {
  beforeEach(() => {
    mocks.stats = okState(zeroStats);
    mocks.campaigns = okState(emptyList);
  });

  it("erro nas metricas nao vira cards zerados", () => {
    mocks.stats = errorState("Nao foi possivel carregar metricas.");

    render(<AdminAnuncios />);

    expect(screen.getByText("Metricas indisponiveis")).toBeTruthy();
    expect(screen.queryByText("Orcamento")).toBeNull();
    expect(screen.queryByText("Total")).toBeNull();
  });

  it("erro na fila nao vira 'nenhuma campanha encontrada'", () => {
    mocks.campaigns = errorState("Nao foi possivel listar anuncios.");

    render(<AdminAnuncios />);

    expect(screen.getByText("Nao foi possivel listar anuncios.")).toBeTruthy();
    expect(screen.queryByText("Nenhuma campanha encontrada.")).toBeNull();
  });

  it("vazio real segue vazio e orcamento invalido e sinalizado", () => {
    mocks.stats = okState({ ...zeroStats, total: 3, invalidBudgetRows: 2 });

    render(<AdminAnuncios />);

    expect(screen.getByText("Nenhuma campanha encontrada.")).toBeTruthy();
    expect(screen.getByText(/2 campanha\(s\) com orcamento invalido/)).toBeTruthy();
  });
});
