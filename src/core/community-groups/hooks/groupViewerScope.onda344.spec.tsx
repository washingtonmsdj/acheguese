import type { PropsWithChildren } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  useGroupMessageReports,
  useGroupMessages,
  useToggleGroupMessageLike,
} from "./useGroupQueries";

const mocks = vi.hoisted(() => ({
  session: {
    user: { id: "user-a" } as { id: string } | null,
    activeProfile: { id: "profile-a" } as { id: string } | null,
  },
  getGroupMessages: vi.fn(),
  getGroupMessageReports: vi.fn(),
  toggleGroupMessageLike: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => mocks.session,
}));

vi.mock("@/core/social/services/SocialGroupInteractionsService", () => ({
  SocialGroupInteractionsService: {
    getGroupMessages: mocks.getGroupMessages,
    getGroupMessageReports: mocks.getGroupMessageReports,
    toggleGroupMessageLike: mocks.toggleGroupMessageLike,
  },
}));

vi.mock("@/core/social/services/GroupService", () => ({
  GroupService: { getGroupMessageById: vi.fn() },
}));

vi.mock("@/core/realtime", () => ({
  realtimeService: {
    subscribeToGroupMessages: vi.fn(() => ({ unsubscribe: vi.fn() })),
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const messageA = {
  id: "msg-1",
  group_id: "group-1",
  sender_profile_id: "profile-a",
  content: "mensagem vista por A",
  created_at: "2026-12-18T10:00:00.000Z",
  likes_count: 1,
  is_liked: true,
};
const messageB = { ...messageA, content: "mensagem vista por B", is_liked: false };

describe("onda344b — cache do grupo amarrado ao viewer (conta+perfil)", () => {
  beforeEach(() => {
    mocks.session.user = { id: "user-a" };
    mocks.session.activeProfile = { id: "profile-a" };
    mocks.getGroupMessages.mockReset();
    mocks.getGroupMessageReports.mockReset();
    mocks.toggleGroupMessageLike.mockReset();
  });

  it("chat: trocar de conta/perfil não exibe mensagens nem is_liked do viewer anterior", async () => {
    mocks.getGroupMessages.mockResolvedValueOnce([messageA]);
    const { result, rerender } = renderHook(() => useGroupMessages("group-1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.data?.[0]?.is_liked).toBe(true));

    const pendingB = deferred<typeof messageB[]>();
    mocks.getGroupMessages.mockReturnValueOnce(pendingB.promise);
    mocks.session.user = { id: "user-b" };
    mocks.session.activeProfile = { id: "profile-b" };
    rerender();

    // Enquanto B carrega, nada de A pode aparecer (nem do cache).
    expect(result.current.data).toBeUndefined();
    expect(mocks.getGroupMessages).toHaveBeenCalledTimes(2);

    await act(async () => pendingB.resolve([messageB]));
    await waitFor(() => expect(result.current.data?.[0]?.is_liked).toBe(false));
  });

  it("denúncias: fila de moderação do grupo não vaza para a próxima conta", async () => {
    mocks.getGroupMessageReports.mockResolvedValueOnce([
      { id: "report-a", status: "pending" },
    ]);
    const { result, rerender } = renderHook(
      () => useGroupMessageReports("group-1", true),
      { wrapper: createWrapper() },
    );
    await waitFor(() => expect(result.current.data).toHaveLength(1));

    const pendingB = deferred<Array<{ id: string; status: string }>>();
    mocks.getGroupMessageReports.mockReturnValueOnce(pendingB.promise);
    mocks.session.user = { id: "user-b" };
    mocks.session.activeProfile = { id: "profile-b" };
    rerender();

    expect(result.current.data).toBeUndefined();
    expect(mocks.getGroupMessageReports).toHaveBeenCalledTimes(2);

    await act(async () => pendingB.resolve([]));
    await waitFor(() => expect(result.current.data).toEqual([]));
  });

  it("curtir atualiza o cache do viewer atual (chave escopada coerente)", async () => {
    mocks.getGroupMessages
      .mockResolvedValueOnce([messageA])
      .mockResolvedValue([{ ...messageA, likes_count: 0, is_liked: false }]);
    mocks.toggleGroupMessageLike.mockResolvedValue({
      success: true,
      state: { message_id: "msg-1", likes_count: 0, is_liked: false },
    });
    const wrapper = createWrapper();
    const messages = renderHook(() => useGroupMessages("group-1"), { wrapper });
    await waitFor(() => expect(messages.result.current.data?.[0]?.is_liked).toBe(true));

    const toggle = renderHook(() => useToggleGroupMessageLike("group-1"), {
      wrapper,
    });
    await act(async () => {
      await toggle.result.current.mutateAsync("msg-1");
    });

    await waitFor(() =>
      expect(messages.result.current.data?.[0]?.is_liked).toBe(false),
    );
  });

  it("sem sessão o chat público continua carregando (sem bloqueio inventado)", async () => {
    mocks.session.user = null;
    mocks.session.activeProfile = null;
    mocks.getGroupMessages.mockResolvedValue([messageB]);
    const { result } = renderHook(() => useGroupMessages("group-1"), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
  });
});
