import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 338B (mensagens): resíduo da 334B — abrir a conversa marcava como
// lida no servidor, mas o badge de não-lidas da lista continuava mostrando
// o contador antigo até o próximo fetchConversations (não-lido falso).
// O badge só zera após o markThreadRead confirmado; falha preserva.

const mocks = vi.hoisted(() => ({
  profileId: "profile-a" as string | null,
  listConversationPreviews: vi.fn(),
  listMessagePage: vi.fn(),
  markThreadRead: vi.fn(),
  subscribeToMessages: vi.fn(),
}));

vi.mock("@/core/messaging", () => ({
  communityDirectMessagingService: {
    listConversationPreviews: mocks.listConversationPreviews,
    listMessagePage: mocks.listMessagePage,
    markThreadRead: mocks.markThreadRead,
    subscribeToMessages: mocks.subscribeToMessages,
    createOrGetThread: vi.fn(),
    sendMessage: vi.fn(),
    reportThread: vi.fn(),
    setThreadBlocked: vi.fn(),
  },
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    activeProfile: mocks.profileId ? { id: mocks.profileId } : null,
  }),
}));

vi.mock("@/shared/utils/friendlyError", () => ({
  getFriendlyErrorMessage: (error: unknown, fallback: string) =>
    error instanceof Error ? error.message : fallback,
}));

import { useCommunityDirectMessages } from "./useCommunityDirectMessages";

const preview = (id: string, unread: number) => ({ id, unread_count: unread });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profileId = "profile-a";
  mocks.markThreadRead.mockResolvedValue(undefined);
  mocks.subscribeToMessages.mockReturnValue({ unsubscribe: vi.fn() });
  mocks.listMessagePage.mockResolvedValue({ items: [], nextCursor: null });
});

describe("useCommunityDirectMessages — badge após leitura confirmada (onda 338B)", () => {
  it("abrir a conversa zera só o badge dela após markThreadRead", async () => {
    mocks.listConversationPreviews.mockResolvedValue({
      items: [preview("thread-1", 3), preview("thread-2", 2)],
    });
    const view = renderHook(() => useCommunityDirectMessages());

    await act(async () => {
      await view.result.current.fetchConversations();
    });
    await act(async () => {
      await view.result.current.fetchMessages("thread-1");
    });

    expect(mocks.markThreadRead).toHaveBeenCalledWith("profile-a", "thread-1");
    expect(
      view.result.current.conversations.map((c) => [c.id, c.unread_count]),
    ).toEqual([
      ["thread-1", 0],
      ["thread-2", 2],
    ]);
  });

  it("falha ao marcar como lida preserva o badge (sem leitura falsa)", async () => {
    mocks.listConversationPreviews.mockResolvedValue({
      items: [preview("thread-1", 3)],
    });
    mocks.markThreadRead.mockRejectedValue(new Error("sem rede"));
    const view = renderHook(() => useCommunityDirectMessages());

    await act(async () => {
      await view.result.current.fetchConversations();
    });
    await act(async () => {
      await view.result.current.fetchMessages("thread-1");
    });

    expect(view.result.current.conversations[0].unread_count).toBe(3);
  });

  it("mensagem realtime na conversa aberta zera o badge após confirmar leitura", async () => {
    let realtimeCallback: ((message: unknown) => void) | null = null;
    mocks.subscribeToMessages.mockImplementation(
      (_threadId: string, callback: (message: unknown) => void) => {
        realtimeCallback = callback;
        return { unsubscribe: vi.fn() };
      },
    );
    mocks.listConversationPreviews
      .mockResolvedValueOnce({ items: [preview("thread-1", 0)] })
      .mockResolvedValueOnce({ items: [preview("thread-1", 1)] });
    const view = renderHook(() => useCommunityDirectMessages());

    await act(async () => {
      await view.result.current.fetchConversations();
    });
    await act(async () => {
      await view.result.current.fetchMessages("thread-1");
    });
    // Nova mensagem chegou: a lista volta a mostrar 1 não-lida.
    await act(async () => {
      await view.result.current.fetchConversations();
    });
    expect(view.result.current.conversations[0].unread_count).toBe(1);

    await act(async () => {
      realtimeCallback?.({
        id: "msg-1",
        thread_id: "thread-1",
        sender_profile_id: "other",
        body: "oi",
        is_removed: false,
        created_at: "2026-12-18T00:00:00.000Z",
      });
    });

    expect(view.result.current.conversations[0].unread_count).toBe(0);
  });
});
