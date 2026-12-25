import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 319B: o estado publicado do DM comunitário não tinha dono.
// O reset por profileId roda em useEffect (depois do paint): no primeiro
// render do perfil novo, conversas/mensagens/erro do anterior ainda eram
// expostos — a página derivava a conversa selecionada deles e disparava
// fetchMessages da thread alheia sob o perfil novo. Trocar de conversa no
// mesmo perfil também exibia as mensagens da thread anterior como se
// fossem da aberta enquanto a carga não resolvia.

const mocks = vi.hoisted(() => ({
  profileId: "profile-a" as string | null,
  listConversationPreviews: vi.fn(),
  listMessagePage: vi.fn(),
  markThreadRead: vi.fn(),
  subscribeToMessages: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    activeProfile: mocks.profileId ? { id: mocks.profileId } : null,
  }),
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

import { useCommunityDirectMessages } from "./useCommunityDirectMessages";

function preview(id: string) {
  return {
    id,
    community_id: "community-1",
    context_post_id: null,
    post_title: "post",
    post_type: "recomendacao",
    post_image_url: "",
    other_profile_id: "other-1",
    other_profile_name: "Outra pessoa",
    other_profile_avatar: "",
    other_profile_verified: false,
    last_message_at: "2026-12-18T02:00:00.000Z",
    last_message_text: "oi",
    unread_count: 0,
    blocked_by_me: false,
    blocked_by_other: false,
    closed_at: null,
    created_at: "2026-12-18T02:00:00.000Z",
  };
}

function message(id: string, threadId: string) {
  return {
    id,
    thread_id: threadId,
    sender_profile_id: "other-1",
    body: `corpo-${id}`,
    is_removed: false,
    created_at: "2026-12-18T02:00:00.000Z",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useCommunityDirectMessages estado com dono (onda 319B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.profileId = "profile-a";
    mocks.markThreadRead.mockResolvedValue(undefined);
    mocks.subscribeToMessages.mockReturnValue({ unsubscribe: vi.fn() });
  });

  it("primeiro render do perfil novo não expõe conversas/mensagens/erro do anterior", async () => {
    mocks.listConversationPreviews.mockResolvedValue({
      items: [preview("thread-a")],
      nextCursor: null,
    });
    mocks.listMessagePage.mockResolvedValue({
      items: [message("msg-a", "thread-a")],
      nextCursor: null,
    });

    const snapshots: Array<{
      profileId: string | null;
      conversationIds: string[];
      messageIds: string[];
      error: string | null;
      isLoading: boolean;
    }> = [];
    const view = renderHook(() => {
      const result = useCommunityDirectMessages();
      snapshots.push({
        profileId: mocks.profileId,
        conversationIds: result.conversations.map((item) => item.id),
        messageIds: result.messages.map((item) => item.id),
        error: result.error,
        isLoading: result.isLoading,
      });
      return result;
    });

    await act(async () => {
      await view.result.current.fetchConversations();
      await view.result.current.fetchMessages("thread-a");
    });
    expect(view.result.current.conversations).toHaveLength(1);
    expect(view.result.current.messages).toHaveLength(1);

    snapshots.length = 0;
    mocks.profileId = "profile-b";
    view.rerender();

    // O primeiro render já sob o perfil novo (antes do efeito de reset)
    // não pode carregar nada do anterior, e deve parecer pendente —
    // nunca caixa vazia definitiva nem erro alheio.
    const firstOfNewProfile = snapshots.find(
      (snapshot) => snapshot.profileId === "profile-b",
    );
    expect(firstOfNewProfile).toBeDefined();
    expect(firstOfNewProfile?.conversationIds).toEqual([]);
    expect(firstOfNewProfile?.messageIds).toEqual([]);
    expect(firstOfNewProfile?.error).toBeNull();
    expect(firstOfNewProfile?.isLoading).toBe(true);
  });

  it("trocar de conversa não exibe mensagens da thread anterior como da aberta", async () => {
    const secondPage = deferred<{
      items: ReturnType<typeof message>[];
      nextCursor: null;
    }>();
    mocks.listMessagePage
      .mockResolvedValueOnce({
        items: [message("msg-1", "thread-1")],
        nextCursor: { createdAt: "2026-12-18T02:00:00.000Z", id: "msg-1" },
      })
      .mockReturnValueOnce(secondPage.promise);

    const view = renderHook(() => useCommunityDirectMessages());
    await act(async () => {
      await view.result.current.fetchMessages("thread-1");
    });
    expect(view.result.current.messages.map((item) => item.id)).toEqual([
      "msg-1",
    ]);
    expect(view.result.current.hasOlderMessages).toBe(true);

    let pending!: Promise<void>;
    act(() => {
      pending = view.result.current.fetchMessages("thread-2");
    });

    // Enquanto thread-2 carrega: nada de thread-1, sem paginação dela.
    expect(view.result.current.messages).toEqual([]);
    expect(view.result.current.hasOlderMessages).toBe(false);
    expect(view.result.current.isLoading).toBe(true);

    await act(async () => {
      secondPage.resolve({
        items: [message("msg-2", "thread-2")],
        nextCursor: null,
      });
      await pending;
    });
    expect(view.result.current.messages.map((item) => item.id)).toEqual([
      "msg-2",
    ]);
    expect(view.result.current.isLoading).toBe(false);
  });

  it("recarga que falha no mesmo perfil preserva conversas (erro ≠ vazio)", async () => {
    mocks.listConversationPreviews
      .mockResolvedValueOnce({
        items: [preview("thread-a")],
        nextCursor: null,
      })
      .mockRejectedValueOnce(new Error("db down"));

    const view = renderHook(() => useCommunityDirectMessages());
    await act(async () => {
      await view.result.current.fetchConversations();
    });
    await act(async () => {
      await view.result.current.fetchConversations();
    });

    expect(view.result.current.conversations.map((item) => item.id)).toEqual([
      "thread-a",
    ]);
    expect(view.result.current.error).not.toBeNull();
    expect(view.result.current.isLoading).toBe(false);
  });
});
