import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 299B (mensagens): mutations/realtime do DM comunitário sem guarda de
// dono/conversa. A 293B guardou as leituras; envio, denúncia, bloqueio,
// criação e o callback realtime ainda aplicavam estado da conta/conversa
// anterior sobre a tela vigente após troca em voo.
const mocks = vi.hoisted(() => ({
  profileId: "profile-a" as string | null,
  listConversationPreviews: vi.fn(),
  listMessagePage: vi.fn(),
  markThreadRead: vi.fn(),
  subscribeToMessages: vi.fn(),
  createOrGetThread: vi.fn(),
  sendMessage: vi.fn(),
  reportThread: vi.fn(),
  setThreadBlocked: vi.fn(),
}));

vi.mock("@/core/messaging", () => ({
  communityDirectMessagingService: {
    listConversationPreviews: mocks.listConversationPreviews,
    listMessagePage: mocks.listMessagePage,
    markThreadRead: mocks.markThreadRead,
    subscribeToMessages: mocks.subscribeToMessages,
    createOrGetThread: mocks.createOrGetThread,
    sendMessage: mocks.sendMessage,
    reportThread: mocks.reportThread,
    setThreadBlocked: mocks.setThreadBlocked,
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const message = (id: string, threadId: string) => ({
  id,
  thread_id: threadId,
  sender_profile_id: "profile-a",
  body: "oi",
  is_removed: false,
  created_at: "2026-12-18T00:00:00Z",
});

const emptyPage = { items: [], nextCursor: null };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profileId = "profile-a";
  mocks.markThreadRead.mockResolvedValue(undefined);
  mocks.listMessagePage.mockResolvedValue(emptyPage);
  mocks.listConversationPreviews.mockResolvedValue(emptyPage);
  mocks.subscribeToMessages.mockReturnValue({ unsubscribe: vi.fn() });
});

describe("useCommunityDirectMessages — dono nas mutations/realtime (onda 299B)", () => {
  it("envio que resolve após trocar de conversa não anexa na conversa aberta", async () => {
    const pending = deferred<ReturnType<typeof message>>();
    mocks.sendMessage.mockReturnValueOnce(pending.promise);
    const view = renderHook(() => useCommunityDirectMessages("community-1"));

    await act(async () => {
      await view.result.current.fetchMessages("thread-1");
    });
    let sendPromise!: Promise<boolean>;
    act(() => {
      sendPromise = view.result.current.sendMessage("thread-1", "oi");
    });
    await act(async () => {
      await view.result.current.fetchMessages("thread-2");
    });
    await act(async () => {
      pending.resolve(message("msg-1", "thread-1"));
      await sendPromise;
    });

    // Enviou de verdade (true), mas a thread-2 não exibe mensagem da thread-1.
    await expect(sendPromise).resolves.toBe(true);
    expect(view.result.current.messages).toEqual([]);
  });

  it("erro de envio da conta anterior não aparece na conta nova", async () => {
    const pending = deferred<never>();
    mocks.sendMessage.mockReturnValueOnce(pending.promise);
    const view = renderHook(() => useCommunityDirectMessages("community-1"));

    await act(async () => {
      await view.result.current.fetchMessages("thread-1");
    });
    let sendPromise!: Promise<boolean>;
    act(() => {
      sendPromise = view.result.current.sendMessage("thread-1", "oi");
    });
    mocks.profileId = "profile-b";
    view.rerender();
    await act(async () => {
      pending.reject(new Error("falha da conta A"));
      await sendPromise;
    });

    await expect(sendPromise).resolves.toBe(false);
    expect(view.result.current.error).toBeNull();
  });

  it("bloqueio que resolve após troca de conta não recarrega inbox da anterior", async () => {
    const pending = deferred<void>();
    mocks.setThreadBlocked.mockReturnValueOnce(pending.promise);
    const view = renderHook(() => useCommunityDirectMessages("community-1"));

    let blockPromise!: Promise<boolean>;
    act(() => {
      blockPromise = view.result.current.deactivateConversation("thread-1");
    });
    mocks.profileId = "profile-b";
    view.rerender();
    await act(async () => {
      pending.resolve(undefined);
      await blockPromise;
    });

    await expect(blockPromise).resolves.toBe(true);
    expect(mocks.listConversationPreviews).not.toHaveBeenCalled();
    expect(view.result.current.conversations).toEqual([]);
  });

  it("criação que resolve após troca de conta não entrega thread da anterior", async () => {
    const pending = deferred<string>();
    mocks.createOrGetThread.mockReturnValueOnce(pending.promise);
    const view = renderHook(() => useCommunityDirectMessages("community-1"));

    let createPromise!: Promise<string | null>;
    act(() => {
      createPromise = view.result.current.createOrGetConversation(
        { id: "post-1", title: "Post", type: "alerta" },
        "profile-x",
      );
    });
    mocks.profileId = "profile-b";
    view.rerender();
    await act(async () => {
      pending.resolve("thread-da-conta-a");
      await createPromise;
    });

    await expect(createPromise).resolves.toBeNull();
  });

  it("realtime de outra thread/conta anterior não entra na conversa aberta", async () => {
    let realtimeCallback: ((msg: ReturnType<typeof message>) => void) | null =
      null;
    mocks.subscribeToMessages.mockImplementation(
      (_threadId: string, callback: typeof realtimeCallback) => {
        realtimeCallback = callback;
        return { unsubscribe: vi.fn() };
      },
    );
    const view = renderHook(() => useCommunityDirectMessages("community-1"));

    await act(async () => {
      await view.result.current.fetchMessages("thread-1");
    });
    // Evento com thread_id alheio (entrega obsoleta/malformada).
    act(() => {
      realtimeCallback?.(message("msg-alheia", "thread-9"));
    });
    expect(view.result.current.messages).toEqual([]);
    expect(mocks.markThreadRead).toHaveBeenCalledTimes(1); // só o fetch

    // Evento legítimo da thread aberta continua entrando.
    act(() => {
      realtimeCallback?.({
        ...message("msg-ok", "thread-1"),
        sender_profile_id: "other",
      });
    });
    expect(view.result.current.messages.map((m) => m.id)).toEqual(["msg-ok"]);
  });
});
