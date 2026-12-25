import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCommentInteractions } from "./useCommentInteractions";

const mocks = vi.hoisted(() => ({
  likeComment: vi.fn(),
  unlikeComment: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    activeProfile: { id: "profile-1" },
  }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

vi.mock("@/core/comments/services", () => ({
  CommentService: {
    likeComment: mocks.likeComment,
    unlikeComment: mocks.unlikeComment,
  },
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("useCommentInteractions — curtida em voo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("refresh atrasado não desfaz a curtida otimista em voo", async () => {
    const gate = deferred<{ success: boolean }>();
    mocks.likeComment.mockReturnValue(gate.promise);

    const { result } = renderHook(() => useCommentInteractions("post-1"));
    act(() => result.current.initializeComment("c1", false, 3));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.handleLike("c1");
    });
    expect(result.current.getCommentState("c1")).toEqual({
      isLiked: true,
      likesCount: 4,
    });

    // Leitura iniciada antes do clique resolve agora, com o estado antigo.
    act(() => result.current.initializeComment("c1", false, 3));
    expect(result.current.getCommentState("c1")).toEqual({
      isLiked: true,
      likesCount: 4,
    });

    await act(async () => {
      gate.resolve({ success: true });
      await pending;
    });
    expect(result.current.getCommentState("c1")).toEqual({
      isLiked: true,
      likesCount: 4,
    });
  });

  it("duplo clique síncrono dispara uma única curtida", async () => {
    const gate = deferred<{ success: boolean }>();
    mocks.likeComment.mockReturnValue(gate.promise);

    const { result } = renderHook(() => useCommentInteractions("post-1"));
    act(() => result.current.initializeComment("c1", false, 0));

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.handleLike("c1");
      second = result.current.handleLike("c1");
    });
    expect(mocks.likeComment).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve({ success: true });
      await Promise.all([first, second]);
    });
    expect(result.current.getCommentState("c1")).toEqual({
      isLiked: true,
      likesCount: 1,
    });
  });

  it("descurtir nunca deixa a contagem negativa", async () => {
    mocks.unlikeComment.mockResolvedValue({ success: true });

    const { result } = renderHook(() => useCommentInteractions("post-1"));
    act(() => result.current.initializeComment("c1", true, 0));

    await act(async () => {
      await result.current.handleLike("c1");
    });
    expect(result.current.getCommentState("c1")).toEqual({
      isLiked: false,
      likesCount: 0,
    });
  });

  it("initialize fora de voo continua aplicando o estado lido", () => {
    const { result } = renderHook(() => useCommentInteractions("post-1"));
    act(() => result.current.initializeComment("c1", true, 7));
    expect(result.current.getCommentState("c1")).toEqual({
      isLiked: true,
      likesCount: 7,
    });
  });
});
