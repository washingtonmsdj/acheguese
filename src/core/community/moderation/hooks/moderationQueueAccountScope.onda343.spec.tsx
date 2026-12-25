import type { PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCommunityModerationStats } from "./useCommunityModerationStats";
import { usePendingComments } from "./usePendingComments";
import { usePendingPosts } from "./usePendingPosts";

const mocks = vi.hoisted(() => ({
  user: null as { id: string } | null,
  listPendingPosts: vi.fn(),
  listPendingComments: vi.fn(),
  getStats: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: mocks.user }),
}));

vi.mock("../CommunityContentModerationService", () => ({
  communityContentModerationService: {
    listPendingPosts: mocks.listPendingPosts,
    listPendingComments: mocks.listPendingComments,
    getStats: mocks.getStats,
  },
}));

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function useQueue() {
  return {
    posts: usePendingPosts({ pageSize: 12 }),
    comments: usePendingComments({ pageSize: 12 }),
    stats: useCommunityModerationStats(),
  };
}

const page = (id: string) => ({
  items: [{ id }],
  nextPage: undefined,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = null;
});

describe("fila de moderação amarrada à conta (onda 343B)", () => {
  it("trocar de conta não serve posts/comentários/stats em cache da anterior", async () => {
    mocks.user = { id: "moderadora-a" };
    mocks.listPendingPosts.mockResolvedValue(page("post-da-a"));
    mocks.listPendingComments.mockResolvedValue(page("comentario-da-a"));
    mocks.getStats.mockResolvedValue({ pending_reports: { posts: 7 } });

    const { result, rerender } = renderHook(useQueue, {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.posts.posts).toHaveLength(1));
    await waitFor(() =>
      expect(result.current.comments.comments).toHaveLength(1),
    );
    await waitFor(() => expect(result.current.stats.data).toBeDefined());

    // Conta B na mesma sessão SPA: a leitura dela ainda não resolveu, e
    // nada da conta A pode aparecer enquanto isso.
    mocks.user = { id: "conta-b" };
    mocks.listPendingPosts.mockReturnValue(new Promise(() => {}));
    mocks.listPendingComments.mockReturnValue(new Promise(() => {}));
    mocks.getStats.mockReturnValue(new Promise(() => {}));
    rerender();

    expect(result.current.posts.posts).toEqual([]);
    expect(result.current.comments.comments).toEqual([]);
    expect(result.current.stats.data).toBeUndefined();
    expect(mocks.listPendingPosts).toHaveBeenCalledTimes(2);
    expect(mocks.listPendingComments).toHaveBeenCalledTimes(2);
    expect(mocks.getStats).toHaveBeenCalledTimes(2);
  });

  it("sem sessão (ou id em branco) não consulta o serviço, nem via refetch", async () => {
    mocks.user = { id: "   " };

    const { result } = renderHook(useQueue, { wrapper: createWrapper() });

    expect(result.current.posts.posts).toEqual([]);
    expect(result.current.comments.comments).toEqual([]);
    expect(result.current.stats.data).toBeUndefined();
    expect(mocks.listPendingPosts).not.toHaveBeenCalled();
    expect(mocks.listPendingComments).not.toHaveBeenCalled();
    expect(mocks.getStats).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.posts.refetch();
      await result.current.comments.refetch();
      await result.current.stats.refetch();
    });

    expect(mocks.listPendingPosts).not.toHaveBeenCalled();
    expect(mocks.listPendingComments).not.toHaveBeenCalled();
    expect(mocks.getStats).not.toHaveBeenCalled();
    expect(result.current.posts.posts).toEqual([]);
    expect(result.current.stats.data).toBeUndefined();
  });

  it("conta provada carrega a própria fila normalmente", async () => {
    mocks.user = { id: "moderadora-a" };
    mocks.listPendingPosts.mockResolvedValue(page("post-1"));
    mocks.listPendingComments.mockResolvedValue(page("comentario-1"));
    mocks.getStats.mockResolvedValue({ pending_reports: { posts: 1 } });

    const { result } = renderHook(useQueue, { wrapper: createWrapper() });

    await waitFor(() =>
      expect(result.current.posts.posts).toEqual([{ id: "post-1" }]),
    );
    await waitFor(() =>
      expect(result.current.comments.comments).toEqual([{ id: "comentario-1" }]),
    );
    await waitFor(() =>
      expect(result.current.stats.data).toEqual({
        pending_reports: { posts: 1 },
      }),
    );
  });
});
