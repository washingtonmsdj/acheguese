import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
  isFavorited: vi.fn(),
  getFavoriteIdsForBusinesses: vi.fn(),
  setFavorite: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock("@/core/business/services/BusinessFavoriteService", () => ({
  BusinessFavoriteService: {
    isFavorited: mocks.isFavorited,
    getFavoriteIdsForBusinesses: mocks.getFavoriteIdsForBusinesses,
    setFavorite: mocks.setFavorite,
  },
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

import {
  useCanonicalBusinessFavorite,
  useCanonicalBusinessFavorites,
} from "../useCanonicalBusinessFavorite";

const BUSINESS_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useCanonicalBusinessFavorite (onda294a)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id: "user-1" };
  });

  it("erro de leitura: estado desconhecido (null), toggle fail-closed sem gravar", async () => {
    mocks.isFavorited.mockRejectedValue(new Error("rpc down"));
    const { result } = renderHook(
      () => useCanonicalBusinessFavorite(BUSINESS_ID),
      { wrapper },
    );

    await waitFor(() => expect(result.current.favoriteError).toBeTruthy());
    expect(result.current.isFavorite).toBeNull();

    await act(async () => {
      await expect(result.current.toggleFavorite()).resolves.toBeNull();
    });
    expect(mocks.setFavorite).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("loading: estado desconhecido (null), toggle nao grava as cegas", async () => {
    mocks.isFavorited.mockReturnValue(new Promise<boolean>(() => {}));
    const { result } = renderHook(
      () => useCanonicalBusinessFavorite(BUSINESS_ID),
      { wrapper },
    );

    expect(result.current.isFavorite).toBeNull();
    await act(async () => {
      await expect(result.current.toggleFavorite()).resolves.toBeNull();
    });
    expect(mocks.setFavorite).not.toHaveBeenCalled();
  });

  it("anonimo: nao favoritado conhecido, toggle pede login sem gravar", async () => {
    mocks.user = null;
    const { result } = renderHook(
      () => useCanonicalBusinessFavorite(BUSINESS_ID),
      { wrapper },
    );

    expect(result.current.isFavorite).toBe(false);
    await act(async () => {
      await expect(result.current.toggleFavorite()).resolves.toBeNull();
    });
    expect(mocks.setFavorite).not.toHaveBeenCalled();
    expect(mocks.isFavorited).not.toHaveBeenCalled();
  });

  it("conhecido: toggle grava o inverso e so anuncia sucesso confirmado", async () => {
    mocks.isFavorited.mockResolvedValueOnce(false).mockResolvedValue(true);
    mocks.setFavorite.mockResolvedValue(true);
    const { result } = renderHook(
      () => useCanonicalBusinessFavorite(BUSINESS_ID),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isFavorite).toBe(false));
    await act(async () => {
      await expect(result.current.toggleFavorite()).resolves.toBe(true);
    });
    expect(mocks.setFavorite).toHaveBeenCalledWith(BUSINESS_ID, true);
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.isFavorite).toBe(true));
  });

  it("RPC devolve estado divergente do pedido: erro, sem sucesso falso", async () => {
    mocks.isFavorited.mockResolvedValue(true);
    mocks.setFavorite.mockResolvedValue(true);
    const { result } = renderHook(
      () => useCanonicalBusinessFavorite(BUSINESS_ID),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isFavorite).toBe(true));
    await act(async () => {
      await expect(result.current.toggleFavorite()).rejects.toThrow();
    });
    expect(mocks.setFavorite).toHaveBeenCalledWith(BUSINESS_ID, false);
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalled();
    expect(result.current.isFavorite).toBe(true);
  });
});

describe("useCanonicalBusinessFavorites (onda294a)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id: "user-1" };
  });

  it("erro de leitura: status desconhecido, toggle fail-closed sem gravar", async () => {
    mocks.getFavoriteIdsForBusinesses.mockRejectedValue(new Error("rpc down"));
    const { result } = renderHook(
      () => useCanonicalBusinessFavorites([BUSINESS_ID]),
      { wrapper },
    );

    await waitFor(() => expect(result.current.favoritesError).toBeTruthy());
    expect(result.current.favoritesStatus).toBe("unknown");
    await act(async () => {
      await expect(result.current.toggleFavorite(BUSINESS_ID)).resolves.toBeNull();
    });
    expect(mocks.setFavorite).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("empresa fora da lista consultada: toggle fail-closed (estado nao provado)", async () => {
    mocks.getFavoriteIdsForBusinesses.mockResolvedValue([BUSINESS_ID]);
    const { result } = renderHook(
      () => useCanonicalBusinessFavorites([BUSINESS_ID]),
      { wrapper },
    );

    await waitFor(() => expect(result.current.favoritesStatus).toBe("known"));
    await act(async () => {
      await expect(result.current.toggleFavorite(OTHER_ID)).resolves.toBeNull();
    });
    expect(mocks.setFavorite).not.toHaveBeenCalled();
  });

  it("conhecido: desfavorita e sucesso so com retorno confirmado", async () => {
    mocks.getFavoriteIdsForBusinesses.mockResolvedValueOnce([BUSINESS_ID]).mockResolvedValue([]);
    mocks.setFavorite.mockResolvedValue(false);
    const { result } = renderHook(
      () => useCanonicalBusinessFavorites([BUSINESS_ID]),
      { wrapper },
    );

    await waitFor(() => expect(result.current.favoritesStatus).toBe("known"));
    await act(async () => {
      await expect(result.current.toggleFavorite(BUSINESS_ID)).resolves.toBe(false);
    });
    expect(mocks.setFavorite).toHaveBeenCalledWith(BUSINESS_ID, false);
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("RPC devolve estado divergente: erro, sem sucesso falso", async () => {
    mocks.getFavoriteIdsForBusinesses.mockResolvedValue([]);
    mocks.setFavorite.mockResolvedValue(false);
    const { result } = renderHook(
      () => useCanonicalBusinessFavorites([BUSINESS_ID]),
      { wrapper },
    );

    await waitFor(() => expect(result.current.favoritesStatus).toBe("known"));
    await act(async () => {
      await expect(result.current.toggleFavorite(BUSINESS_ID)).rejects.toThrow();
    });
    expect(mocks.setFavorite).toHaveBeenCalledWith(BUSINESS_ID, true);
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalled();
  });
});
