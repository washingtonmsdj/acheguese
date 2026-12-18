import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const engagement = vi.hoisted(() => ({
  hasLikedPost: vi.fn(),
  likePost: vi.fn(),
  unlikePost: vi.fn(),
  hasSavedPost: vi.fn(),
  savePost: vi.fn(),
  unsavePost: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    activeProfile: { id: "profile-1", isActive: true },
  }),
}));

vi.mock("@/core/posts/services", () => ({
  PostsFacade: { mutations: { deletePostByAuthor: vi.fn() } },
  postService: { recordPostShare: vi.fn() },
}));

vi.mock("@/core/engagement/services/PostEngagementService", () => ({
  PostEngagementService: engagement,
}));

vi.mock("@/core/feed", () => ({
  communityFeedQueryKeys: { root: ["community-feed"] },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { usePostActions } from "./usePostActions";

const DETAIL_KEY = ["community-post", "territory-1", "post-1"];

interface DetailPost {
  id: string;
  is_liked: boolean;
  likes_count: number;
  is_saved: boolean;
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData<DetailPost>(DETAIL_KEY, {
    id: "post-1",
    is_liked: false,
    likes_count: 3,
    is_saved: false,
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => usePostActions(), { wrapper });
  return { queryClient, result };
}

describe("usePostActions — cache do detalhe do post (onda 311B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    engagement.hasLikedPost.mockResolvedValue(false);
    engagement.likePost.mockResolvedValue({ success: true });
    engagement.hasSavedPost.mockResolvedValue(false);
    engagement.savePost.mockResolvedValue({ success: true });
  });

  it("curtir no detalhe atualiza is_liked/likes_count do cache community-post", async () => {
    const { queryClient, result } = setup();

    act(() => result.current.likePost("post-1"));

    await waitFor(() => {
      expect(queryClient.getQueryData<DetailPost>(DETAIL_KEY)).toMatchObject({
        is_liked: true,
        likes_count: 4,
      });
    });
  });

  it("salvar no detalhe atualiza is_saved do cache community-post", async () => {
    const { queryClient, result } = setup();

    act(() => result.current.savePost("post-1"));

    await waitFor(() => {
      expect(queryClient.getQueryData<DetailPost>(DETAIL_KEY)).toMatchObject({
        is_saved: true,
      });
    });
  });

  it("erro ao curtir desfaz o otimista no detalhe (sem sucesso falso)", async () => {
    engagement.likePost.mockResolvedValue({ success: false, error: "falhou" });
    const { queryClient, result } = setup();

    act(() => result.current.likePost("post-1"));

    await waitFor(() => expect(engagement.likePost).toHaveBeenCalled());
    await waitFor(() => {
      expect(queryClient.getQueryData<DetailPost>(DETAIL_KEY)).toMatchObject({
        is_liked: false,
        likes_count: 3,
      });
    });
  });

  it("não toca no detalhe de outro post", async () => {
    const { queryClient, result } = setup();
    const otherKey = ["community-post", "territory-1", "post-2"];
    queryClient.setQueryData<DetailPost>(otherKey, {
      id: "post-2",
      is_liked: false,
      likes_count: 7,
      is_saved: false,
    });

    act(() => result.current.likePost("post-1"));

    await waitFor(() => {
      expect(queryClient.getQueryData<DetailPost>(DETAIL_KEY)?.is_liked).toBe(true);
    });
    expect(queryClient.getQueryData<DetailPost>(otherKey)).toMatchObject({
      is_liked: false,
      likes_count: 7,
    });
  });
});
