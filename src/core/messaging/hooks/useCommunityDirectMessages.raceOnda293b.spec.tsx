import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 293B (mensagens): leituras de DM comunitário sem guarda de sequência.
// Troca de conta com fetch em voo repovoava a inbox com conversas da conta
// anterior (o reset por profileId era sobrescrito pela resposta tardia), e
// trocar de conversa rápido fazia a resposta antiga sobrescrever mensagens/
// cursor da conversa aberta. Resposta obsoleta não pode tocar estado, erro
// nem loading da leitura vigente.

const mocks = vi.hoisted(() => ({
  profileId: "profile-a" as string | null,
  listConversationPreviews: vi.fn(),
  listMessagePage: vi.fn(),
  markThreadRead: vi.fn(),
  subscribeToMessages: vi.fn(() => ({ unsubscribe: vi.fn() })),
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const preview = (id: string) => ({ thread_id: id });
const message = (id: string) => ({ id, sender_profile_id: "other" });
const page = (ids: string[]) => ({
  items: ids.map(message),
  nextCursor: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profileId = "profile-a";
  mocks.markThreadRead.mockResolvedValue(undefined);
  mocks.subscribeToMessages.mockReturnValue({ unsubscribe: vi.fn() });
});

describe("useCommunityDirectMessages — guarda de sequência (onda 293B)", () => {
  it("resposta da conta anterior não repovoa a inbox após troca de perfil", async () => {
    const pending = deferred<{ items: unknown[] }>();
    mocks.listConversationPreviews.mockReturnValueOnce(pending.promise);
    const view = renderHook(() => useCommunityDirectMessages());

    let fetchPromise!: Promise<void>;
    act(() => {
      fetchPromise = view.result.current.fetchConversations();
    });
    expect(view.result.current.isLoading).toBe(true);

    mocks.profileId = "profile-b";
    view.rerender();
    expect(view.result.current.conversations).toEqual([]);

    await act(async () => {
      pending.resolve({ items: [preview("thread-da-conta-a")] });
      await fetchPromise;
    });

    expect(view.result.current.conversations).toEqual([]);
    expect(view.result.current.error).toBeNull();
  });

  it("conversa aberta por último vence resposta tardia da anterior", async () => {
    const first = deferred<ReturnType<typeof page>>();
    const second = deferred<ReturnType<typeof page>>();
    mocks.listMessagePage
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const view = renderHook(() => useCommunityDirectMessages());

    let firstFetch!: Promise<void>;
    let secondFetch!: Promise<void>;
    act(() => {
      firstFetch = view.result.current.fetchMessages("thread-1");
    });
    act(() => {
      secondFetch = view.result.current.fetchMessages("thread-2");
    });

    await act(async () => {
      second.resolve(page(["msg-thread-2"]));
      await secondFetch;
    });
    expect(view.result.current.messages.map((m) => m.id)).toEqual([
      "msg-thread-2",
    ]);

    await act(async () => {
      first.resolve(page(["msg-thread-1"]));
      await firstFetch;
    });

    expect(view.result.current.messages.map((m) => m.id)).toEqual([
      "msg-thread-2",
    ]);
    // Leitura obsoleta também não marca como lida a conversa abandonada.
    expect(mocks.markThreadRead).toHaveBeenCalledTimes(1);
    expect(mocks.markThreadRead).toHaveBeenCalledWith(
      "profile-a",
      "thread-2",
    );
    expect(view.result.current.isLoading).toBe(false);
  });

  it("erro de leitura obsoleta não apaga a conversa vigente nem vira erro dela", async () => {
    const first = deferred<ReturnType<typeof page>>();
    mocks.listMessagePage
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(page(["msg-thread-2"]));
    const view = renderHook(() => useCommunityDirectMessages());

    let firstFetch!: Promise<void>;
    act(() => {
      firstFetch = view.result.current.fetchMessages("thread-1");
    });
    await act(async () => {
      await view.result.current.fetchMessages("thread-2");
    });
    expect(view.result.current.messages.map((m) => m.id)).toEqual([
      "msg-thread-2",
    ]);

    await act(async () => {
      first.reject(new Error("rede caiu"));
      await firstFetch;
    });

    expect(view.result.current.messages.map((m) => m.id)).toEqual([
      "msg-thread-2",
    ]);
    expect(view.result.current.error).toBeNull();
    expect(view.result.current.isLoading).toBe(false);
  });

  it("falha ao marcar como lida não finge falha ao buscar mensagens", async () => {
    mocks.listMessagePage.mockResolvedValueOnce(page(["msg-1"]));
    mocks.markThreadRead.mockRejectedValueOnce(new Error("sem permissão"));
    const view = renderHook(() => useCommunityDirectMessages());

    await act(async () => {
      await view.result.current.fetchMessages("thread-1");
    });

    expect(view.result.current.messages.map((m) => m.id)).toEqual(["msg-1"]);
    expect(view.result.current.error).toContain("marcar");
    expect(view.result.current.isLoading).toBe(false);
  });
});
