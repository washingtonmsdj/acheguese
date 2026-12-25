/**
 * Onda 287B — favorito do anúncio: desconhecido ≠ não-favorito.
 *
 * A 281 fez a leitura de salvos lançar em erro, mas o hook convertia
 * loading/erro em `isFavorite=false` e o toggle assumia esse false:
 * clicava em "salvar" num anúncio já salvo (upsert ignoreDuplicates =
 * sucesso falso "Anúncio salvo") e nunca oferecia remover/retry.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  activeProfile: { id: "profile-1" } as { id: string } | null,
  isFavorite: vi.fn(),
  addFavorite: vi.fn(),
  removeFavorite: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: mocks.activeProfile }),
}));
vi.mock("@/core/classifieds/services/ClassifiedFavoriteService", () => ({
  ClassifiedFavoriteService: {
    isFavorite: mocks.isFavorite,
    addFavorite: mocks.addFavorite,
    removeFavorite: mocks.removeFavorite,
  },
}));

import { useClassifiedFavorite } from "./useClassifiedFavorite";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

describe("useClassifiedFavorite — desconhecido não é não-favorito (287B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.activeProfile = { id: "profile-1" };
    mocks.addFavorite.mockResolvedValue(undefined);
    mocks.removeFavorite.mockResolvedValue(undefined);
  });

  it("loading: isFavorite é null e toggle não salva às cegas", async () => {
    const pending = deferred<boolean>();
    mocks.isFavorite.mockReturnValue(pending.promise);

    const { result } = renderHook(() => useClassifiedFavorite("ad-1"), {
      wrapper,
    });

    expect(result.current.isFavorite).toBeNull();
    await act(async () => {
      await expect(result.current.toggleFavorite()).rejects.toThrow(
        /confirmar/i,
      );
    });
    expect(mocks.addFavorite).not.toHaveBeenCalled();
    expect(mocks.removeFavorite).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve(true);
    });
    await waitFor(() => expect(result.current.isFavorite).toBe(true));
  });

  it("erro de leitura: isFavorite null + isError, toggle bloqueado, retry recupera", async () => {
    mocks.isFavorite.mockRejectedValueOnce(new Error("rede caiu"));

    const { result } = renderHook(() => useClassifiedFavorite("ad-1"), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.isFavorite).toBeNull();
    await act(async () => {
      await expect(result.current.toggleFavorite()).rejects.toThrow(
        /confirmar/i,
      );
    });
    expect(mocks.addFavorite).not.toHaveBeenCalled();
    expect(mocks.removeFavorite).not.toHaveBeenCalled();

    mocks.isFavorite.mockResolvedValueOnce(true);
    await act(async () => {
      await result.current.refetchFavorite();
    });
    await waitFor(() => expect(result.current.isFavorite).toBe(true));
    expect(result.current.isError).toBe(false);
  });

  it("dado conhecido mas refetch falhou: toggle não age sobre estado stale", async () => {
    mocks.isFavorite.mockResolvedValueOnce(true);
    const { result } = renderHook(() => useClassifiedFavorite("ad-1"), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isFavorite).toBe(true));

    mocks.isFavorite.mockRejectedValueOnce(new Error("rede caiu"));
    await act(async () => {
      await result.current.refetchFavorite();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    await act(async () => {
      await expect(result.current.toggleFavorite()).rejects.toThrow(
        /confirmar/i,
      );
    });
    expect(mocks.removeFavorite).not.toHaveBeenCalled();
    expect(mocks.addFavorite).not.toHaveBeenCalled();
  });

  it("conhecido false salva e conhecido true remove", async () => {
    mocks.isFavorite.mockResolvedValueOnce(false);
    const first = renderHook(() => useClassifiedFavorite("ad-1"), { wrapper });
    await waitFor(() => expect(first.result.current.isFavorite).toBe(false));
    await act(async () => {
      await expect(first.result.current.toggleFavorite()).resolves.toBe(true);
    });
    expect(mocks.addFavorite).toHaveBeenCalledWith("ad-1");
    expect(mocks.removeFavorite).not.toHaveBeenCalled();
    first.unmount();

    mocks.isFavorite.mockResolvedValueOnce(true);
    const second = renderHook(() => useClassifiedFavorite("ad-1"), {
      wrapper,
    });
    await waitFor(() => expect(second.result.current.isFavorite).toBe(true));
    await act(async () => {
      await expect(second.result.current.toggleFavorite()).resolves.toBe(
        false,
      );
    });
    expect(mocks.removeFavorite).toHaveBeenCalledWith("ad-1");
  });

  it("sem perfil: canFavorite false, estado null, toggle pede login sem chamar serviço", async () => {
    mocks.activeProfile = null;
    const { result } = renderHook(() => useClassifiedFavorite("ad-1"), {
      wrapper,
    });

    expect(result.current.canFavorite).toBe(false);
    expect(result.current.isFavorite).toBeNull();
    await act(async () => {
      await expect(result.current.toggleFavorite()).rejects.toThrow(
        /conta/i,
      );
    });
    expect(mocks.isFavorite).not.toHaveBeenCalled();
    expect(mocks.addFavorite).not.toHaveBeenCalled();
  });
});
