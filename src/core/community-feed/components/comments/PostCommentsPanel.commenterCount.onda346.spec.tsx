import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CommunityComment } from "@/core/community-feed/hooks/comments/useComments";

const commentsMock = vi.hoisted(() => ({ current: [] as CommunityComment[] }));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: null, isLoading: false, isError: false }),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: null, activeProfile: null }),
}));

vi.mock("@/core/community-feed/hooks/comments/useComments", () => ({
  useComments: () => ({
    comments: commentsMock.current,
    loading: false,
    fetchComments: vi.fn(async () => commentsMock.current),
    addComment: vi.fn(),
    removeComment: vi.fn(),
  }),
}));

vi.mock("@/core/community-feed/hooks/comments/useCommentInteractions", () => ({
  useCommentInteractions: () => ({
    handleLike: vi.fn(),
    getCommentState: () => ({ isLiked: false, likesCount: 0 }),
    initializeComment: vi.fn(),
    isProcessing: {},
  }),
}));

vi.mock("@/core/community-feed/hooks/comments/useCommentActions", () => ({
  useCommentActions: () => ({
    submitting: false,
    submitComment: vi.fn(),
    deleteComment: vi.fn(),
  }),
}));

vi.mock("@/core/community-feed/hooks/useModeration", () => ({
  useModeration: () => ({ reportCommentAsync: vi.fn() }),
}));

vi.mock("@/core/moderation", () => ({
  COMMUNITY_REPORT_REASON_OPTIONS: [],
  ReportReasonDialog: () => null,
}));

vi.mock("@/shared/components/ConfirmActionDialog", () => ({
  ConfirmActionDialog: () => null,
}));

vi.mock("./CommentsList", () => ({
  CommentsList: () => null,
}));

vi.mock("./CommentsModalComposer", () => ({
  CommentsModalComposer: () => null,
}));

import { PostCommentsPanel } from "./PostCommentsPanel";

function comment(
  id: string,
  authorProfileId: string,
  replies: CommunityComment[] = [],
): CommunityComment {
  return {
    id,
    post_id: "post-1",
    author_profile_id: authorProfileId,
    author_name: authorProfileId,
    content: `comentário ${id}`,
    parent_id: null,
    created_at: "2026-12-18T10:00:00.000Z",
    likes_count: 0,
    is_liked: false,
    replies,
  };
}

describe("PostCommentsPanel — contagem de vizinhos (onda 346B)", () => {
  it("conta autores distintos, não comentários: 3 comentários de 2 vizinhos", () => {
    commentsMock.current = [
      comment("c1", "maria", [comment("c2", "maria")]),
      comment("c3", "joao"),
    ];

    render(<PostCommentsPanel postId="post-1" />);

    expect(screen.getByText("de 2 vizinhos")).toBeVisible();
    expect(screen.queryByText("de 3 vizinhos")).toBeNull();
  });

  it("um vizinho com vários comentários continua sendo um", () => {
    commentsMock.current = [
      comment("c1", "maria", [comment("c2", "maria")]),
      comment("c3", "maria"),
    ];

    render(<PostCommentsPanel postId="post-1" />);

    expect(screen.getByText("3 comentários")).toBeVisible();
    expect(screen.queryByText(/^de \d+ vizinho/)).toBeNull();
  });

  it("autor sem id não vira vizinho inventado", () => {
    commentsMock.current = [comment("c1", ""), comment("c2", "  ")];

    render(<PostCommentsPanel postId="post-1" />);

    expect(screen.getByText("2 comentários")).toBeVisible();
    expect(screen.queryByText(/^de \d+ vizinho/)).toBeNull();
  });

  it("sem comentários, o vazio legítimo continua vazio", () => {
    commentsMock.current = [];

    render(<PostCommentsPanel postId="post-1" />);

    expect(
      screen.getByText("0 comentários"),
    ).toBeVisible();
  });
});
