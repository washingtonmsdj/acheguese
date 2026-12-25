import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listConversationPreviews = vi.fn();
let sessionProfileId: string | undefined = "profile-1";

vi.mock("@/core/messaging", () => ({
  communityDirectMessagingService: {
    listConversationPreviews: (...args: unknown[]) =>
      listConversationPreviews(...args),
    listMessagePage: vi.fn(),
    markThreadRead: vi.fn(),
    subscribeToMessages: vi.fn(() => ({ unsubscribe: vi.fn() })),
  },
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    activeProfile: sessionProfileId ? { id: sessionProfileId } : null,
  }),
}));

import { useCommunityDirectMessages } from "./useCommunityDirectMessages";

function preview(id: string) {
  return { id, last_message_at: "2026-12-18T10:00:00.000Z" };
}

describe("useCommunityDirectMessages older conversations (onda 345b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionProfileId = "profile-1";
  });

  it("pages older conversations with the cursor instead of truncating at 50", async () => {
    listConversationPreviews
      .mockResolvedValueOnce({
        items: [preview("t2"), preview("t1")],
        nextCursor: { lastMessageAt: "2026-12-18T10:00:00.000Z", id: "t1" },
      })
      .mockResolvedValueOnce({
        items: [preview("t1"), preview("t0")],
        nextCursor: null,
      });

    const { result } = renderHook(() => useCommunityDirectMessages());
    await act(async () => {
      await result.current.fetchConversations();
    });
    expect(result.current.hasOlderConversations).toBe(true);

    await act(async () => {
      await result.current.loadOlderConversations();
    });

    expect(listConversationPreviews).toHaveBeenLastCalledWith({
      profileId: "profile-1",
      limit: 50,
      cursor: { lastMessageAt: "2026-12-18T10:00:00.000Z", id: "t1" },
    });
    expect(result.current.conversations.map((item) => item.id)).toEqual([
      "t2",
      "t1",
      "t0",
    ]);
    expect(result.current.hasOlderConversations).toBe(false);
  });

  it("keeps list and cursor on error so the button retries the same page", async () => {
    listConversationPreviews
      .mockResolvedValueOnce({
        items: [preview("t1")],
        nextCursor: { lastMessageAt: "2026-12-18T10:00:00.000Z", id: "t1" },
      })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ items: [preview("t0")], nextCursor: null });

    const { result } = renderHook(() => useCommunityDirectMessages());
    await act(async () => {
      await result.current.fetchConversations();
    });
    await act(async () => {
      await result.current.loadOlderConversations();
    });

    expect(result.current.conversations.map((item) => item.id)).toEqual(["t1"]);
    expect(result.current.hasOlderConversations).toBe(true);
    expect(result.current.olderConversationsError).toBeTruthy();

    await act(async () => {
      await result.current.loadOlderConversations();
    });
    expect(result.current.conversations.map((item) => item.id)).toEqual([
      "t1",
      "t0",
    ]);
    expect(result.current.olderConversationsError).toBeNull();
  });

  it("never pages with a cursor from another profile", async () => {
    listConversationPreviews.mockResolvedValueOnce({
      items: [preview("t1")],
      nextCursor: { lastMessageAt: "2026-12-18T10:00:00.000Z", id: "t1" },
    });

    const { result, rerender } = renderHook(() =>
      useCommunityDirectMessages(),
    );
    await act(async () => {
      await result.current.fetchConversations();
    });
    expect(result.current.hasOlderConversations).toBe(true);

    sessionProfileId = "profile-2";
    rerender();
    expect(result.current.hasOlderConversations).toBe(false);

    await act(async () => {
      await result.current.loadOlderConversations();
    });
    expect(listConversationPreviews).toHaveBeenCalledTimes(1);
  });
});
