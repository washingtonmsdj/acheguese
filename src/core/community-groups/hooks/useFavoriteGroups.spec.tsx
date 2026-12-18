import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 285B — consumidor useFavoriteGroups: erro != vazio.
// A falha do getGroupsPage (que passou a propagar na 284B) precisa
// chegar ao consumidor como isError + refetch, nunca como data: [].

const session = vi.hoisted(() => ({
  current: {
    user: { id: "user-1" } as { id: string } | null,
    activeProfile: { id: "profile-1", userId: "user-1" } as {
      id: string;
      userId?: string;
    } | null,
  },
}));

const getGroupsPage = vi.hoisted(() => vi.fn());

vi.mock("@/core/session", () => ({
  useSessionContext: () => session.current,
}));

vi.mock("@/core/community-groups/services/CommunityGroupsService", () => ({
  CommunityGroupsService: {
    getGroupsPage: (...args: unknown[]) => getGroupsPage(...args),
  },
}));

import { useFavoriteGroups } from "./useFavoriteGroups";

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

const emptyPage = { items: [], totalCount: 0, hasMore: false, nextOffset: null };

describe("useFavoriteGroups — erro nao vira lista vazia", () => {
  beforeEach(() => {
    getGroupsPage.mockReset();
    session.current = {
      user: { id: "user-1" },
      activeProfile: { id: "profile-1", userId: "user-1" },
    };
  });

  it("falha de leitura expoe isError e data indefinido (nao [])", async () => {
    getGroupsPage.mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useFavoriteGroups(), { wrapper: makeWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(result.current.error?.message).toBe("boom");
  });

  it("vazio legitimo e sucesso com []", async () => {
    getGroupsPage.mockResolvedValue(emptyPage);
    const { result } = renderHook(() => useFavoriteGroups(), { wrapper: makeWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
    expect(result.current.isError).toBe(false);
  });

  it("retry via refetch recupera apos a falha", async () => {
    getGroupsPage
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({
        items: [
          {
            id: "group-1",
            name: "Avisos da Santa Cruz",
            members_count: 3,
            avatar_url: null,
          },
        ],
        totalCount: 1,
        hasMore: false,
        nextOffset: null,
      });
    const { result } = renderHook(() => useFavoriteGroups(), { wrapper: makeWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => expect(result.current.isError).toBe(false));
    expect(result.current.data).toEqual([
      { id: "group-1", name: "Avisos da Santa Cruz", members: "3", icon: "??" },
    ]);
  });

  it("sessao incompleta nao busca nem finge sucesso vazio", async () => {
    session.current = {
      user: { id: "user-1" },
      activeProfile: { id: "profile-1" },
    };
    const { result } = renderHook(() => useFavoriteGroups(), { wrapper: makeWrapper() });

    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toBeUndefined();
    expect(result.current.isSuccess).toBe(false);
    expect(getGroupsPage).not.toHaveBeenCalled();
  });
});
