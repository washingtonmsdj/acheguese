import type { PropsWithChildren } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePostActions } from "./usePostActions";

const mocks = vi.hoisted(() => ({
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
  PostEngagementService: mocks,
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function wrapper({ children }: PropsWithChildren) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("usePostActions: toggle em voo não duplica (onda 343B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.likePost.mockResolvedValue({ success: true });
    mocks.unlikePost.mockResolvedValue({ success: true });
    mocks.savePost.mockResolvedValue({ success: true });
    mocks.unsavePost.mockResolvedValue({ success: true });
  });

  it("duplo clique em curtir no mesmo post dispara um único toggle; após assentar, o próximo clique descurte", async () => {
    const gate = deferred<boolean>();
    mocks.hasLikedPost.mockReturnValueOnce(gate.promise);
    const { result } = renderHook(() => usePostActions(), { wrapper });

    act(() => {
      result.current.likePost("post-1");
      result.current.likePost("post-1");
    });

    await waitFor(() => expect(mocks.hasLikedPost).toHaveBeenCalledTimes(1));
    // Segundo clique foi ignorado na hora, não enfileirado.
    expect(mocks.hasLikedPost).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve(false);
    });
    await waitFor(() => expect(mocks.likePost).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.isLiking).toBe(false));

    // Trava liberada ao assentar: clique novo é toggle legítimo (descurtir).
    mocks.hasLikedPost.mockResolvedValueOnce(true);
    act(() => {
      result.current.likePost("post-1");
    });
    await waitFor(() => expect(mocks.unlikePost).toHaveBeenCalledTimes(1));
  });

  it("salvar em voo bloqueia só o mesmo post; outro post segue livre", async () => {
    const gate = deferred<boolean>();
    mocks.hasSavedPost.mockImplementation((postId: string) =>
      postId === "post-1" ? gate.promise : Promise.resolve(false),
    );
    const { result } = renderHook(() => usePostActions(), { wrapper });

    act(() => {
      result.current.savePost("post-1");
      result.current.savePost("post-1");
      result.current.savePost("post-2");
    });

    await waitFor(() =>
      expect(mocks.savePost).toHaveBeenCalledWith("post-2"),
    );
    expect(
      mocks.hasSavedPost.mock.calls.filter(([id]) => id === "post-1"),
    ).toHaveLength(1);

    await act(async () => {
      gate.resolve(false);
    });
    await waitFor(() =>
      expect(mocks.savePost).toHaveBeenCalledWith("post-1"),
    );
    expect(mocks.savePost).toHaveBeenCalledTimes(2);
  });
});
