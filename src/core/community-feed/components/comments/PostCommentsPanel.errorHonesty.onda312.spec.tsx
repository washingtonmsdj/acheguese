import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCommentsByPost: vi.fn(),
  stable: {
    submitComment: vi.fn(),
    deleteComment: vi.fn(),
    handleLike: vi.fn(),
    getCommentState: () => ({ isLiked: false, likesCount: 0 }),
    initializeComment: vi.fn(),
    isProcessing: {},
    reportCommentAsync: vi.fn(),
  },
}));

vi.mock("@/core/comments/services", () => ({
  CommentService: { getCommentsByPost: mocks.getCommentsByPost },
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: null, isLoading: false, isError: false }),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    activeProfile: { id: "profile-1", name: "Vizinho", avatarUrl: null },
  }),
}));
vi.mock("@/core/community-feed/hooks/comments/useCommentActions", () => ({
  useCommentActions: () => ({
    submitting: false,
    submitComment: mocks.stable.submitComment,
    deleteComment: mocks.stable.deleteComment,
  }),
}));
vi.mock("@/core/community-feed/hooks/comments/useCommentInteractions", () => ({
  useCommentInteractions: () => ({
    handleLike: mocks.stable.handleLike,
    getCommentState: mocks.stable.getCommentState,
    initializeComment: mocks.stable.initializeComment,
    isProcessing: mocks.stable.isProcessing,
  }),
}));
vi.mock("@/core/community-feed/hooks/useModeration", () => ({
  useModeration: () => ({ reportCommentAsync: mocks.stable.reportCommentAsync }),
}));
vi.mock("@/core/moderation", () => ({
  COMMUNITY_REPORT_REASON_OPTIONS: [],
  ReportReasonDialog: () => null,
}));
vi.mock("@/shared/components/ConfirmActionDialog", () => ({
  ConfirmActionDialog: () => null,
}));
vi.mock("./CommentsModalComposer", () => ({
  CommentsModalComposer: () => null,
}));

import { PostCommentsPanel } from "./PostCommentsPanel";

function comment(id: string, postId: string, content: string) {
  return {
    id,
    post_id: postId,
    author_profile_id: "author-1",
    profile: { displayName: "Autora", avatarUrl: null },
    content,
    parent_id: null,
    created_at: "2026-12-18T00:00:00.000Z",
    likes_count: 0,
    is_liked: false,
    replies: [],
  };
}

describe("PostCommentsPanel — erro de leitura não é conversa vazia (onda 312B)", () => {
  beforeEach(() => {
    mocks.getCommentsByPost.mockReset();
  });

  it("falha inicial mostra erro com retry, nunca 'ninguém comentou'; retry recupera", async () => {
    mocks.getCommentsByPost
      .mockRejectedValueOnce(new Error("rede caiu"))
      .mockResolvedValueOnce({ comments: [comment("c1", "post-1", "Comentário real")], nextCursor: null });

    render(<PostCommentsPanel postId="post-1" />);

    expect(
      await screen.findByText("Não foi possível carregar os comentários"),
    ).toBeTruthy();
    expect(screen.queryByText(/Ainda ninguém comentou/)).toBeNull();
    expect(screen.queryByText("Nenhum comentário ainda")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Comentário real")).toBeTruthy();
    expect(
      screen.queryByText("Não foi possível carregar os comentários"),
    ).toBeNull();
  });

  it("vazio legítimo continua sendo vazio, sem erro", async () => {
    mocks.getCommentsByPost.mockResolvedValueOnce({ comments: [], nextCursor: null });

    render(<PostCommentsPanel postId="post-1" />);

    expect(await screen.findByText("Nenhum comentário ainda")).toBeTruthy();
    expect(
      screen.queryByText("Não foi possível carregar os comentários"),
    ).toBeNull();
  });

  it("trocar de post não exibe comentários do post anterior nem aceita resposta atrasada dele", async () => {
    let resolveOld!: (value: unknown) => void;
    const oldPending = new Promise((resolve) => {
      resolveOld = resolve;
    });
    mocks.getCommentsByPost
      .mockReturnValueOnce(oldPending)
      .mockResolvedValueOnce({ comments: [comment("c2", "post-2", "Do post novo")], nextCursor: null });

    const { rerender } = render(<PostCommentsPanel postId="post-1" />);
    rerender(<PostCommentsPanel postId="post-2" />);

    expect(await screen.findByText("Do post novo")).toBeTruthy();

    resolveOld({ comments: [comment("c1", "post-1", "Do post antigo")], nextCursor: null });
    await waitFor(() => {
      expect(screen.queryByText("Do post antigo")).toBeNull();
    });
    expect(screen.getByText("Do post novo")).toBeTruthy();
  });
});
