import type { ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useGastronomySetup } from "../hooks/useGastronomySetup";
import GastronomySetupPage from "../pages/GastronomySetupPage";

/**
 * Onda 294A — erro de leitura do perfil gastronomico nao e "sem perfil".
 *
 * Antes: getByBusinessId devolvia {data:null,error} e o hook fazia
 * select:(r)=>r.data sem lancar; fetchError ficava nulo, isNew=!profile
 * verdadeiro e a pagina mostrava o formulario em branco de ativacao para
 * negocio que ja tinha perfil, com save() chamando criacao.
 */

const service = vi.hoisted(() => ({
  getByBusinessId: vi.fn(),
  createProfileForBusiness: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock("@/core/business/services/GastronomyProfileService", () => ({
  GastronomyProfileService: service,
}));

vi.mock("@/core/business/services/gastronomy-runtime.queries", () => ({
  getBusinessCategoryByBusinessDataId: vi.fn(async () => null),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({}),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useOptionalBusinessDashboardContext: () => null,
}));

vi.mock("@/core/verticals", () => ({
  getCuisineSuggestionFromCategory: () => null,
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const saveInput = { business_id: "bd-1", cuisine_type: "pizza" } as never;

beforeEach(() => {
  vi.clearAllMocks();
  service.createProfileForBusiness.mockResolvedValue({ data: { id: "p1" }, error: null });
  service.updateProfile.mockResolvedValue({ data: { id: "p1" }, error: null });
});

describe("useGastronomySetup — erro de leitura", () => {
  it("expoe fetchError, nao marca isNew e bloqueia save sem criar/atualizar", async () => {
    service.getByBusinessId.mockResolvedValue({ data: null, error: "falha de rede" });

    const { result } = renderHook(() => useGastronomySetup("bd-1"), { wrapper });

    await waitFor(() => expect(result.current.fetchError).toBeTruthy());
    expect(result.current.profile).toBeUndefined();
    expect(result.current.isNew).toBe(false);

    await expect(result.current.save(saveInput)).resolves.toBe(false);
    expect(service.createProfileForBusiness).not.toHaveBeenCalled();
    expect(service.updateProfile).not.toHaveBeenCalled();
  });

  it("leitura ok sem perfil: isNew verdadeiro e save cria", async () => {
    service.getByBusinessId.mockResolvedValue({ data: null, error: null });

    const { result } = renderHook(() => useGastronomySetup("bd-1"), { wrapper });

    await waitFor(() => expect(result.current.isNew).toBe(true));
    expect(result.current.fetchError).toBeNull();

    await expect(result.current.save(saveInput)).resolves.toBe(true);
    expect(service.createProfileForBusiness).toHaveBeenCalledTimes(1);
    expect(service.updateProfile).not.toHaveBeenCalled();
  });

  it("leitura ok com perfil: isNew falso e save atualiza", async () => {
    service.getByBusinessId.mockResolvedValue({
      data: { id: "p1", cuisine_type: "pizza" },
      error: null,
    });

    const { result } = renderHook(() => useGastronomySetup("bd-1"), { wrapper });

    await waitFor(() => expect(result.current.profile).toBeTruthy());
    expect(result.current.isNew).toBe(false);

    await expect(result.current.save(saveInput)).resolves.toBe(true);
    expect(service.updateProfile).toHaveBeenCalledTimes(1);
    expect(service.createProfileForBusiness).not.toHaveBeenCalled();
  });
});

describe("GastronomySetupPage — erro de leitura", () => {
  it("mostra alerta + retry em vez do formulario de ativacao; retry relê", async () => {
    service.getByBusinessId
      .mockResolvedValueOnce({ data: null, error: "falha de rede" })
      .mockResolvedValue({ data: null, error: null });

    render(<GastronomySetupPage businessId="biz-1" businessDataId="bd-1" />, { wrapper });

    expect(await screen.findByRole("alert")).toHaveTextContent(/Nao foi possivel carregar/);
    expect(screen.queryByText("Ativar Modulo Gastronomia")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Ativar Modulo Gastronomia")).toBeInTheDocument();
    expect(service.getByBusinessId).toHaveBeenCalledTimes(2);
  });
});
