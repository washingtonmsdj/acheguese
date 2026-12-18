import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  user: { id: "22222222-2222-4222-8222-222222222222" } as { id: string } | null,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc },
}));
vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user }),
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

import { BusinessRecommendationService } from "@/core/business/services/BusinessRecommendationService";
import { useBusinessRecommendation } from "../useBusinessRecommendation";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function rpcByName(handlers: Record<string, () => Promise<unknown>>) {
  mocks.rpc.mockImplementation((name: string) => {
    const handler = handlers[name];
    if (!handler) throw new Error(`rpc inesperada: ${name}`);
    return handler();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = { id: USER_ID };
});

describe("BusinessRecommendationService (onda 300A)", () => {
  it("erro de leitura rejeita em vez de virar 'nao recomendado'", async () => {
    rpcByName({
      is_business_recommended: async () => ({
        data: null,
        error: { message: "outage" },
      }),
    });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).rejects.toThrow();
  });

  it("leitura sem booleano provado rejeita", async () => {
    rpcByName({
      is_business_recommended: async () => ({ data: null, error: null }),
    });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).rejects.toThrow();
  });

  it("id invalido na leitura rejeita em vez de false silencioso", async () => {
    await expect(
      BusinessRecommendationService.isRecommendedByUser("lixo", USER_ID),
    ).rejects.toThrow();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("toggle sem booleano provado rejeita (nunca 'removida' falso)", async () => {
    rpcByName({
      toggle_business_recommendation: async () => ({ data: null, error: null }),
    });
    await expect(
      BusinessRecommendationService.toggleRecommendation(BUSINESS_ID, USER_ID),
    ).rejects.toThrow();
  });

  it("booleanos provados atravessam intactos", async () => {
    rpcByName({
      is_business_recommended: async () => ({ data: true, error: null }),
      toggle_business_recommendation: async () => ({ data: false, error: null }),
    });
    await expect(
      BusinessRecommendationService.isRecommendedByUser(BUSINESS_ID, USER_ID),
    ).resolves.toBe(true);
    await expect(
      BusinessRecommendationService.toggleRecommendation(BUSINESS_ID, USER_ID),
    ).resolves.toBe(false);
  });
});

describe("useBusinessRecommendation (onda 300A)", () => {
  it("erro de leitura: estado desconhecido e toggle fail-closed sem escrita", async () => {
    rpcByName({
      is_business_recommended: async () => ({
        data: null,
        error: { message: "outage" },
      }),
      toggle_business_recommendation: async () => ({ data: true, error: null }),
    });
    const { result } = renderHook(() => useBusinessRecommendation(BUSINESS_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.recommendationError).toBeTruthy());
    expect(result.current.isRecommended).toBeNull();

    let toggled: boolean | null = true;
    await act(async () => {
      toggled = await result.current.toggleRecommendation();
    });
    expect(toggled).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "toggle_business_recommendation",
      expect.anything(),
    );
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalled();
  });

  it("loading: estado desconhecido, nao 'nao recomendado'", async () => {
    rpcByName({
      is_business_recommended: () => new Promise(() => {}),
    });
    const { result } = renderHook(() => useBusinessRecommendation(BUSINESS_ID), {
      wrapper,
    });
    expect(result.current.isRecommended).toBeNull();
    expect(result.current.loading).toBe(true);
  });

  it("estado conhecido alterna e confirma pelo retorno do RPC", async () => {
    rpcByName({
      is_business_recommended: async () => ({ data: true, error: null }),
      toggle_business_recommendation: async () => ({ data: false, error: null }),
    });
    const { result } = renderHook(() => useBusinessRecommendation(BUSINESS_ID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isRecommended).toBe(true));
    await act(async () => {
      await result.current.toggleRecommendation();
    });
    await waitFor(() => expect(result.current.isRecommended).toBe(false));
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Recomendacao removida");
  });

  it("anonimo: false conhecido, toggle pede login sem RPC", async () => {
    mocks.user = null;
    const { result } = renderHook(() => useBusinessRecommendation(BUSINESS_ID), {
      wrapper,
    });
    expect(result.current.isRecommended).toBe(false);
    await act(async () => {
      await result.current.toggleRecommendation();
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith("Faca login para recomendar");
  });
});
