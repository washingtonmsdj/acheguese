import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getGroupMessages = vi.fn();
const toastError = vi.fn();

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { id: "profile-1" } }),
}));
vi.mock("@/core/social/services/SocialGroupInteractionsService", () => ({
  SocialGroupInteractionsService: {
    getGroupMessages: (...args: unknown[]) => getGroupMessages(...args),
  },
}));
vi.mock("@/core/social/services/GroupService", () => ({
  GroupService: { getGroupMessageById: vi.fn() },
}));
vi.mock("@/core/realtime", () => ({
  realtimeService: {
    subscribeToGroupMessages: () => ({ unsubscribe: vi.fn() }),
  },
}));
vi.mock("sonner", () => ({
  toast: { error: (...args: unknown[]) => toastError(...args), success: vi.fn() },
}));

import { useGroupMessages } from "./useGroupQueries";

// 250 mensagens, ids msg-001 (mais antiga) .. msg-250 (mais recente).
const ALL_DESC = Array.from({ length: 250 }, (_, index) => {
  const n = 250 - index;
  return {
    id: `msg-${String(n).padStart(3, "0")}`,
    group_id: "group-1",
    sender_profile_id: "profile-2",
    content: `mensagem ${n}`,
    created_at: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(),
  };
});

function pageFromServer(_groupId: string, limit: number, offset: number) {
  return Promise.resolve(ALL_DESC.slice(offset, offset + limit));
}

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("useGroupMessages — histórico anterior às 100 mais recentes (onda 330B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getGroupMessages.mockImplementation(pageFromServer);
  });

  it("carrega páginas anteriores até esgotar, sem duplicar nem perder ordem", async () => {
    const { result } = renderHook(() => useGroupMessages("group-1"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.data).toHaveLength(100));
    expect(result.current.data?.[0]?.id).toBe("msg-151");
    expect(result.current.hasOlderMessages).toBe(true);

    await act(async () => {
      await result.current.loadOlderMessages();
    });
    expect(getGroupMessages).toHaveBeenLastCalledWith("group-1", 100, 100);
    expect(result.current.data).toHaveLength(200);
    expect(result.current.data?.[0]?.id).toBe("msg-051");
    expect(result.current.hasOlderMessages).toBe(true);

    await act(async () => {
      await result.current.loadOlderMessages();
    });
    expect(result.current.data).toHaveLength(250);
    expect(result.current.data?.[0]?.id).toBe("msg-001");
    expect(result.current.data?.at(-1)?.id).toBe("msg-250");
    expect(new Set(result.current.data?.map((m) => m.id)).size).toBe(250);
    // Última página parcial (50) = histórico esgotado, sem botão fantasma.
    expect(result.current.hasOlderMessages).toBe(false);
  });

  it("refetch da página recente não descarta o histórico já carregado", async () => {
    const { result } = renderHook(() => useGroupMessages("group-1"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.data).toHaveLength(100));
    await act(async () => {
      await result.current.loadOlderMessages();
    });
    expect(result.current.data).toHaveLength(200);

    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.data).toHaveLength(200);
    expect(result.current.data?.[0]?.id).toBe("msg-051");
    expect(result.current.data?.at(-1)?.id).toBe("msg-250");
  });

  it("erro ao carregar anteriores mantém o acesso para tentar de novo", async () => {
    const { result } = renderHook(() => useGroupMessages("group-1"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.data).toHaveLength(100));
    getGroupMessages.mockRejectedValueOnce(new Error("falha de leitura"));

    await act(async () => {
      await result.current.loadOlderMessages();
    });
    expect(result.current.data).toHaveLength(100);
    expect(result.current.hasOlderMessages).toBe(true);
    expect(toastError).toHaveBeenCalled();
  });

  it("grupo com menos de uma página não promete histórico anterior", async () => {
    getGroupMessages.mockImplementation((_g: string, limit: number, offset: number) =>
      Promise.resolve(ALL_DESC.slice(240).slice(offset, offset + limit)),
    );
    const { result } = renderHook(() => useGroupMessages("group-1"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.data).toHaveLength(10));
    expect(result.current.hasOlderMessages).toBe(false);
  });
});
