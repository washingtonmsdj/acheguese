import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  business: {} as Record<string, unknown>,
  switchProfile: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => state.navigate };
});

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => ({
    businessId: state.business.id,
    business: state.business,
  }),
}));

vi.mock("@/core/session/hooks/useSessionContext", () => ({
  useSessionContext: () => ({
    activeProfile: { id: "profile-pessoal" },
    profiles: [{ id: "profile-a" }, { id: "profile-b" }],
    switchProfile: state.switchProfile,
  }),
}));

vi.mock("@/core/messaging/services/BusinessDirectMessagingService", () => ({
  businessDirectMessagingService: { listConversationPreviews: vi.fn() },
}));

vi.mock("@/core/messaging/routes/messagingRoutes", () => ({
  messagingRoutes: { inbox: () => "/mensagens", thread: () => "/mensagens/1" },
}));

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

import BusinessOverviewPage from "./BusinessOverviewPage";

function business(id: string, profileId: string, name: string) {
  return {
    id,
    profile_id: profileId,
    name,
    category: "alimentacao",
    description: "Descricao",
    business_address: "Rua A, 10",
    phone: null,
    status: "active",
    rating: 0,
    total_reviews: 0,
    horario_funcionamento: {},
    banner_url: null,
    logo_url: null,
  };
}

function renderOverview() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = () => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <BusinessOverviewPage messagingAvailable />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const result = render(view());
  return { ...result, rerenderAs: () => result.rerender(view()) };
}

describe("BusinessOverviewPage ativacao de perfil (onda 322A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.business = business("biz-a", "profile-a", "Empresa A");
  });

  it("sucesso da empresa A nao navega nem bloqueia o botao apos trocar para B", async () => {
    let resolveSwitch!: () => void;
    state.switchProfile.mockImplementation(
      () => new Promise<void>((resolve) => { resolveSwitch = resolve; }),
    );
    const { rerenderAs } = renderOverview();

    fireEvent.click(screen.getByRole("button", { name: /Ativar perfil/ }));
    expect(state.switchProfile).toHaveBeenCalledWith("profile-a");

    state.business = business("biz-b", "profile-b", "Empresa B");
    rerenderAs();

    // O pendente e da A: o botao da B nao pode nascer desabilitado.
    expect(screen.getByRole("button", { name: /Ativar perfil/ })).not.toBeDisabled();

    await act(async () => { resolveSwitch(); });

    // Quem trocou de empresa nao e arrastado para a caixa de entrada da A.
    expect(state.navigate).not.toHaveBeenCalled();
  });

  it("erro da empresa A nao e anunciado no contexto da B", async () => {
    let rejectSwitch!: (error: Error) => void;
    state.switchProfile.mockImplementation(
      () => new Promise<void>((_resolve, reject) => { rejectSwitch = reject; }),
    );
    const { rerenderAs } = renderOverview();

    fireEvent.click(screen.getByRole("button", { name: /Ativar perfil/ }));

    state.business = business("biz-b", "profile-b", "Empresa B");
    rerenderAs();

    await act(async () => { rejectSwitch(new Error("falha")); });

    expect(toastError).not.toHaveBeenCalled();
    expect(state.navigate).not.toHaveBeenCalled();
  });

  it("sem troca de empresa, sucesso navega para a caixa de entrada", async () => {
    state.switchProfile.mockResolvedValue(undefined);
    renderOverview();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Ativar perfil/ }));
    });

    expect(state.switchProfile).toHaveBeenCalledWith("profile-a");
    expect(state.navigate).toHaveBeenCalledWith("/mensagens");
  });
});
