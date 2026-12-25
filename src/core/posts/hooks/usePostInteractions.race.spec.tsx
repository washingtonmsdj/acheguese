import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  session: { user: { id: "user-1" } as unknown, activeProfile: { id: "profile-1" } as unknown },
  likePost: vi.fn(),
  unlikePost: vi.fn(),
  savePost: vi.fn(),
  unsavePost: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  invalidateQueries: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => mocks.session,
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}));

vi.mock("@/core/posts/services", () => ({
  postService: { recordPostShare: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock("@/core/engagement/services/PostEngagementService", () => ({
  PostEngagementService: {
    likePost: mocks.likePost,
    unlikePost: mocks.unlikePost,
    savePost: mocks.savePost,
    unsavePost: mocks.unsavePost,
  },
}));

vi.mock("@/core/feed", () => ({
  communityFeedQueryKeys: { root: ["community-feed"] },
}));

vi.mock("@/core/posts/utils/postShare", () => ({
  sharePost: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("sonner", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { usePostInteractions } from "./usePostInteractions";

const initial = { isLiked: false, isSaved: false, likesCount: 10 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session = { user: { id: "user-1" }, activeProfile: { id: "profile-1" } };
  mocks.likePost.mockResolvedValue({ success: true });
  mocks.unlikePost.mockResolvedValue({ success: true });
  mocks.savePost.mockResolvedValue({ success: true });
  mocks.unsavePost.mockResolvedValue({ success: true });
});

describe("usePostInteractions — corrida curtir/salvar (onda 307B)", () => {
  it("curtida confirmada não é revertida pelo initialState velho ao terminar", async () => {
    // Latência real: render intermediário com isProcessing=true acontece
    // antes da resposta; é esse ciclo que fazia o efeito reverter no fim.
    let resolveLike: (value: { success: boolean }) => void = () => {};
    mocks.likePost.mockImplementationOnce(
      () => new Promise((resolve) => { resolveLike = resolve; }),
    );
    const { result } = renderHook(() => usePostInteractions("post-1", initial));

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.handleLike();
    });
    expect(result.current.isProcessing).toBe(true);
    expect(result.current.state.isLiked).toBe(true);

    await act(async () => {
      resolveLike({ success: true });
      await pending;
    });

    expect(mocks.likePost).toHaveBeenCalledTimes(1);
    expect(result.current.isProcessing).toBe(false);
    expect(result.current.state.isLiked).toBe(true);
    expect(result.current.state.likesCount).toBe(11);
  });

  it("duplo clique no mesmo tick dispara uma única chamada", async () => {
    let resolveLike: (value: { success: boolean }) => void = () => {};
    mocks.likePost.mockImplementationOnce(
      () => new Promise((resolve) => { resolveLike = resolve; }),
    );
    const { result } = renderHook(() => usePostInteractions("post-1", initial));

    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.handleLike();
      void result.current.handleLike();
      void result.current.handleSave();
    });

    expect(mocks.likePost).toHaveBeenCalledTimes(1);
    expect(mocks.savePost).not.toHaveBeenCalled();

    await act(async () => {
      resolveLike({ success: true });
      await first;
    });
    expect(result.current.state.isLiked).toBe(true);
    expect(result.current.isProcessing).toBe(false);
  });

  it("logado sem perfil ativo é avisado em curtir e salvar (sem clique morto)", async () => {
    mocks.session = { user: { id: "user-1" }, activeProfile: null };
    const { result } = renderHook(() => usePostInteractions("post-1", initial));

    await act(async () => {
      await result.current.handleLike();
      await result.current.handleSave();
    });

    expect(mocks.likePost).not.toHaveBeenCalled();
    expect(mocks.savePost).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledTimes(2);
    expect(mocks.toastError).toHaveBeenCalledWith(
      expect.stringContaining("Selecione um perfil ativo"),
    );
  });

  it("sincronização em idle continua aplicando initialState novo", () => {
    const { result, rerender } = renderHook(
      ({ state }) => usePostInteractions("post-1", state),
      { initialProps: { state: initial } },
    );
    expect(result.current.state.likesCount).toBe(10);

    rerender({ state: { isLiked: true, isSaved: true, likesCount: 42 } });

    expect(result.current.state).toEqual({
      isLiked: true,
      isSaved: true,
      likesCount: 42,
    });
  });
});
