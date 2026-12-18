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

import type { UnifiedPost } from "@/shared/types/posts";
import { useMessageModal } from "./useMessageModal";

const CURRENT = "11111111-1111-4111-8111-111111111111";
const AUTHOR = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const COMMUNITY = "44444444-4444-4444-8444-444444444444";

function post(authorProfileId: string): UnifiedPost {
  return {
    id: "post-1",
    type: "recomendacao",
    author_profile_id: authorProfileId,
    author_name: "Autora",
    content: "Publicação da comunidade",
    likes_count: 0,
    comments_count: 0,
    created_at: "2026-12-18T00:00:00.000Z",
  } as UnifiedPost;
}

describe("useMessageModal recipient binding (onda 344B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProfileById.mockImplementation(async (id: string) => ({
      id,
      name: "Destinatária",
      display_name: "Destinatária",
      avatar_url: null,
      verified: false,
    }));
    mocks.createOrGetConversation.mockResolvedValue("thread-1");
    mocks.fetchMessages.mockResolvedValue(true);
  });

  it("does not create a conversation with someone other than the post author", async () => {
    const { result } = renderHook(() => useMessageModal(CURRENT, COMMUNITY));

    await act(async () => {
      await result.current.handleOpen("post-1", OTHER, [post(AUTHOR)]);
    });

    expect(mocks.createOrGetConversation).not.toHaveBeenCalled();
    expect(result.current.isOpen).toBe(false);
    expect(result.current.recipientProfile).toBeNull();
  });

  it("does not open a direct message to oneself", async () => {
    const { result } = renderHook(() => useMessageModal(CURRENT, COMMUNITY));

    await act(async () => {
      await result.current.handleOpen("post-1", CURRENT, [post(CURRENT)]);
    });

    expect(mocks.createOrGetConversation).not.toHaveBeenCalled();
    expect(result.current.isOpen).toBe(false);
  });

  it("does not display one profile while messaging another", async () => {
    mocks.getProfileById.mockResolvedValue({
      id: OTHER,
      name: "Outra pessoa",
      display_name: "Outra pessoa",
      avatar_url: null,
      verified: false,
    });
    const { result } = renderHook(() => useMessageModal(CURRENT, COMMUNITY));

    await act(async () => {
      await result.current.handleOpen("post-1", AUTHOR, [post(AUTHOR)]);
    });

    expect(mocks.createOrGetConversation).not.toHaveBeenCalled();
    expect(result.current.isOpen).toBe(false);
    expect(result.current.recipientProfile).toBeNull();
  });

  it("opens the conversation with the post author", async () => {
    const { result } = renderHook(() => useMessageModal(CURRENT, COMMUNITY));

    await act(async () => {
      await result.current.handleOpen("post-1", AUTHOR, [post(AUTHOR)]);
    });

    expect(mocks.createOrGetConversation).toHaveBeenCalledWith(
      expect.objectContaining({ id: "post-1" }),
      AUTHOR,
    );
    expect(result.current.isOpen).toBe(true);
    expect(result.current.recipientProfile?.id).toBe(AUTHOR);
    expect(result.current.conversationId).toBe("thread-1");
  });
});
