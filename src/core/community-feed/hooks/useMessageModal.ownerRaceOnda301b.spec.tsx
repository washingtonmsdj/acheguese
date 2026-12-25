import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProfileById: vi.fn(),
  createOrGetConversation: vi.fn(),
  sendMessage: vi.fn(),
  fetchMessages: vi.fn(),
  reportConversation: vi.fn(),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfileById: mocks.getProfileById },
}));

vi.mock("@/core/messaging/hooks/useCommunityDirectMessages", () => ({
  useCommunityDirectMessages: () => ({
    createOrGetConversation: mocks.createOrGetConversation,
    sendMessage: mocks.sendMessage,
    fetchMessages: mocks.fetchMessages,
    loadOlderMessages: vi.fn(),
    hasOlderMessages: false,
    isLoadingOlder: false,
    reportConversation: mocks.reportConversation,
    messages: [],
  }),
}));

import { useMessageModal } from "./useMessageModal";
import type { UnifiedPost } from "@/shared/types/posts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const post = (id: string) =>
  ({
    id,
    content: `post ${id}`,
    type: "recomendacao",
    author_profile_id: `user-${id.slice(-1)}`,
  }) as unknown as UnifiedPost;
const posts = [post("post-a"), post("post-b")];
const profile = (id: string) => ({
  id,
  display_name: `Nome ${id}`,
  name: `Nome ${id}`,
  avatar_url: null,
  verified: false,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchMessages.mockResolvedValue(true);
  mocks.sendMessage.mockResolvedValue(true);
});

describe("useMessageModal dono/sequência (onda 301B)", () => {
  it("abertura lenta anterior não troca destinatário/conversa da abertura vigente", async () => {
    const slowProfile = deferred<ReturnType<typeof profile>>();
    mocks.getProfileById.mockImplementation((id: string) =>
      id === "user-a" ? slowProfile.promise : Promise.resolve(profile(id)),
    );
    mocks.createOrGetConversation.mockImplementation(
      async (_ctx: unknown, recipientProfileId: string) => `conv-${recipientProfileId}`,
    );
    const { result } = renderHook(() => useMessageModal("me", "community-1"));

    let openA!: Promise<void>;
    act(() => {
      openA = result.current.handleOpen("post-a", "user-a", posts);
    });
    await act(async () => {
      await result.current.handleOpen("post-b", "user-b", posts);
    });
    expect(result.current.conversationId).toBe("conv-user-b");

    await act(async () => {
      slowProfile.resolve(profile("user-a"));
      await openA;
    });
    expect(result.current.isOpen).toBe(true);
    expect(result.current.recipientProfile?.id).toBe("user-b");
    expect(result.current.conversationId).toBe("conv-user-b");
  });

  it("fechar durante a abertura cancela a abertura pendente (não reabre)", async () => {
    const slowProfile = deferred<ReturnType<typeof profile>>();
    mocks.getProfileById.mockReturnValue(slowProfile.promise);
    mocks.createOrGetConversation.mockResolvedValue("conv-user-a");
    const { result } = renderHook(() => useMessageModal("me", "community-1"));

    let opening!: Promise<void>;
    act(() => {
      opening = result.current.handleOpen("post-a", "user-a", posts);
    });
    act(() => result.current.handleClose());
    await act(async () => {
      slowProfile.resolve(profile("user-a"));
      await opening;
    });
    expect(result.current.isOpen).toBe(false);
    expect(result.current.conversationId).toBeNull();
    expect(result.current.recipientProfile).toBeNull();
  });

  it("troca de conta/comunidade durante a abertura não abre conversa da conta anterior", async () => {
    const slowProfile = deferred<ReturnType<typeof profile>>();
    mocks.getProfileById.mockReturnValue(slowProfile.promise);
    mocks.createOrGetConversation.mockResolvedValue("conv-user-a");
    const { result, rerender } = renderHook(
      ({ me, community }: { me: string; community: string }) =>
        useMessageModal(me, community),
      { initialProps: { me: "me-a", community: "community-1" } },
    );

    let opening!: Promise<void>;
    act(() => {
      opening = result.current.handleOpen("post-a", "user-a", posts);
    });
    rerender({ me: "me-b", community: "community-1" });
    await act(async () => {
      slowProfile.resolve(profile("user-a"));
      await opening;
    });
    expect(result.current.isOpen).toBe(false);
    expect(result.current.conversationId).toBeNull();
  });

  it("denúncia resolvendo após trocar de conversa não fecha a conversa vigente; denúncia vigente fecha", async () => {
    mocks.getProfileById.mockImplementation(async (id: string) => profile(id));
    mocks.createOrGetConversation.mockImplementation(
      async (_ctx: unknown, recipientProfileId: string) => `conv-${recipientProfileId}`,
    );
    const slowReport = deferred<boolean>();
    mocks.reportConversation.mockReturnValueOnce(slowReport.promise);
    const { result } = renderHook(() => useMessageModal("me", "community-1"));

    await act(async () => {
      await result.current.handleOpen("post-a", "user-a", posts);
    });
    let reporting!: Promise<void>;
    act(() => {
      reporting = result.current.handleReport();
    });
    await act(async () => {
      await result.current.handleOpen("post-b", "user-b", posts);
    });
    await act(async () => {
      slowReport.resolve(true);
      await reporting;
    });
    expect(result.current.isOpen).toBe(true);
    expect(result.current.conversationId).toBe("conv-user-b");

    mocks.reportConversation.mockResolvedValue(true);
    await act(async () => {
      await result.current.handleReport();
    });
    expect(result.current.isOpen).toBe(false);
    expect(result.current.conversationId).toBeNull();
  });
});
