import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isFavorited: vi.fn(),
  setFavorite: vi.fn(),
  getFavoriteIds: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/core/business/services/BusinessFavoriteService", () => ({
  BusinessFavoriteService: {
    isFavorited: mocks.isFavorited,
    setFavorite: mocks.setFavorite,
    getFavoriteIdsForBusinesses: mocks.getFavoriteIds,
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import {
  useCanonicalBusinessFavorite,
  useCanonicalBusinessFavorites,
} from "../useCanonicalBusinessFavorite";

function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe("favorito: estado desconhecido nao vira toggle (onda 25)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("singular: check falho expoe erro, loading e nao chama setFavorite", async () => {
    mocks.isFavorited.mockRejectedValue(new Error("rpc down"));
    const { result } = renderHook(() => useCanonicalBusinessFavorite("biz-1"), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.favoriteError).toBe(true));
    expect(result.current.loading).toBe(true);
    await act(async () => {
      await expect(result.current.toggleFavorite()).resolves.toBeNull();
    });
    expect(mocks.setFavorite).not.toHaveBeenCalled();
  });

  it("singular: check pendente bloqueia; false genuino alterna para true", async () => {
    let resolveCheck!: (v: boolean) => void;
    mocks.isFavorited.mockReturnValue(
      new Promise<boolean>((r) => { resolveCheck = r; }),
    );
    mocks.setFavorite.mockResolvedValue(true);
    const { result } = renderHook(() => useCanonicalBusinessFavorite("biz-1"), {
      wrapper: wrapper(),
    });
    expect(result.current.loading).toBe(true);
    await act(async () => {
      await expect(result.current.toggleFavorite()).resolves.toBeNull();
    });
    expect(mocks.setFavorite).not.toHaveBeenCalled();
    await act(async () => { resolveCheck(false); });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await expect(result.current.toggleFavorite()).resolves.toBe(true);
    });
    expect(mocks.setFavorite).toHaveBeenCalledWith("biz-1", true);
  });

  it("plural: lista falha nao e 'nenhum favorito' e nao alterna", async () => {
    mocks.getFavoriteIds.mockRejectedValue(new Error("rpc down"));
    const { result } = renderHook(
      () => useCanonicalBusinessFavorites(["biz-1"]),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(result.current.favoritesError).toBe(true));
    expect(result.current.loading).toBe(true);
    await act(async () => {
      await expect(result.current.toggleFavorite("biz-1")).resolves.toBeNull();
    });
    expect(mocks.setFavorite).not.toHaveBeenCalled();
  });

  it("plural: favorito conhecido alterna para false", async () => {
    mocks.getFavoriteIds.mockResolvedValue(["biz-1"]);
    mocks.setFavorite.mockResolvedValue(false);
    const { result } = renderHook(
      () => useCanonicalBusinessFavorites(["biz-1"]),
      { wrapper: wrapper() },
    );
    await waitFor(() => expect(result.current.isFavorite("biz-1")).toBe(true));
    await act(async () => {
      await expect(result.current.toggleFavorite("biz-1")).resolves.toBe(false);
    });
    expect(mocks.setFavorite).toHaveBeenCalledWith("biz-1", false);
  });
});
