import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGastronomySetup } from "../hooks/useGastronomySetup";

/**
 * Onda 310A — sucesso parcial do setup nao e sucesso.
 *
 * GastronomyProfileService devolve { data: perfil, error } quando o
 * perfil gravou mas o cardapio inicial nao foi preparado ("Salve
 * novamente para concluir"). O hook avisava (toast.warning), mas
 * save() retornava Boolean(data) || !error = true e a pagina
 * navegava para fora do setup como se estivesse concluido, sem o
 * gestor poder salvar de novo. Resposta vazia sem erro
 * ({ data: null, error: null }) tambem virava true + toast.success.
 */

const service = vi.hoisted(() => ({
  getByBusinessId: vi.fn(),
  createProfileForBusiness: vi.fn(),
  updateProfile: vi.fn(),
}));

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}));

vi.mock("@/core/business/services/GastronomyProfileService", () => ({
  GastronomyProfileService: service,
}));

vi.mock("@/core/business/services/gastronomy-runtime.queries", () => ({
  getBusinessCategoryByBusinessDataId: vi.fn(async () => null),
}));

vi.mock("sonner", () => ({ toast }));

const saveInput = { business_id: "bd-1", cuisine_type: "pizza" } as never;
const partialError =
  "Perfil salvo, mas o cardapio inicial nao foi preparado. Salve novamente para concluir.";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useGastronomySetup — save parcial/vazio (onda 310)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("criacao parcial (perfil sem cardapio) retorna false e nao anuncia sucesso", async () => {
    service.getByBusinessId.mockResolvedValue({ data: null, error: null });
    service.createProfileForBusiness.mockResolvedValue({
      data: { id: "p1", cuisine_type: "pizza" },
      error: partialError,
    });

    const { result } = renderHook(() => useGastronomySetup("bd-1"), { wrapper });
    await waitFor(() => expect(result.current.isNew).toBe(true));

    await expect(result.current.save(saveInput)).resolves.toBe(false);
    expect(toast.warning).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("atualizacao parcial retorna false para o gestor poder salvar de novo", async () => {
    service.getByBusinessId.mockResolvedValue({
      data: { id: "p1", cuisine_type: "pizza" },
      error: null,
    });
    service.updateProfile.mockResolvedValue({
      data: { id: "p1", cuisine_type: "pizza" },
      error: partialError,
    });

    const { result } = renderHook(() => useGastronomySetup("bd-1"), { wrapper });
    await waitFor(() => expect(result.current.profile).toBeTruthy());

    await expect(result.current.save(saveInput)).resolves.toBe(false);
    expect(service.updateProfile).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("resposta vazia sem erro nao e sucesso", async () => {
    service.getByBusinessId.mockResolvedValue({ data: null, error: null });
    service.createProfileForBusiness.mockResolvedValue({
      data: null,
      error: null,
    });

    const { result } = renderHook(() => useGastronomySetup("bd-1"), { wrapper });
    await waitFor(() => expect(result.current.isNew).toBe(true));

    await expect(result.current.save(saveInput)).resolves.toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("sucesso confirmado (data sem erro) continua true", async () => {
    service.getByBusinessId.mockResolvedValue({ data: null, error: null });
    service.createProfileForBusiness.mockResolvedValue({
      data: { id: "p1", cuisine_type: "pizza" },
      error: null,
    });

    const { result } = renderHook(() => useGastronomySetup("bd-1"), { wrapper });
    await waitFor(() => expect(result.current.isNew).toBe(true));

    await expect(result.current.save(saveInput)).resolves.toBe(true);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });
});
