import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PostCommentsPanel } from "./PostCommentsPanel";

const comment = {
  id: "comment-a",
  post_id: "post-a",
  author_profile_id: "author-a",
  author_name: "Maria",
  content: "Comentário do post A",
  parent_id: null,
  created_at: "2026-12-18T10:00:00.000Z",
  likes_count: 0,
  is_liked: false,
  replies: [],
};

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: null, isLoading: false, isError: false }),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    activeProfile: { id: "profile-1", name: "Eu", avatarUrl: null },
  }),
}));

vi.mock("@/core/community-feed/hooks/comments/useComments", () => ({
  useComments: () => ({
    comments: [comment],
    loading: false,
    fetchComments: vi.fn(async () => [comment]),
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
    submitComment: vi.fn(async () => null),
    deleteComment: vi.fn(async () => false),
  }),
}));

vi.mock("@/core/community-feed/hooks/useModeration", () => ({
  useModeration: () => ({ reportCommentAsync: vi.fn(async () => undefined) }),
}));

vi.mock("@/core/moderation", () => ({
  COMMUNITY_REPORT_REASON_OPTIONS: [],
  ReportReasonDialog: () => null,
}));

vi.mock("@/shared/components/ConfirmActionDialog", () => ({
  ConfirmActionDialog: () => null,
}));

describe("PostCommentsPanel — estado do composer é do post", () => {
  it("trocar de post limpa texto e alvo de resposta do post anterior", () => {
    const { rerender } = render(
      <PostCommentsPanel postId="post-a" currentUserId="profile-1" />,
    );

    // Primeiro "Responder" é a ação do comentário; o segundo envia o composer.
    fireEvent.click(screen.getAllByRole("button", { name: /^responder$/i })[0]);
    const composer = screen.getByPlaceholderText(/responder pra maria/i);
    fireEvent.change(composer, { target: { value: "resposta pro post A" } });
    expect(composer).toHaveValue("resposta pro post A");

    rerender(<PostCommentsPanel postId="post-b" currentUserId="profile-1" />);

    const nextComposer = screen.getByPlaceholderText(/escreva pro seu bairro/i);
    expect(nextComposer).toHaveValue("");
    expect(screen.queryByPlaceholderText(/responder pra maria/i)).toBeNull();
  });

  it("mesmo post preserva o texto digitado", () => {
    const { rerender } = render(
      <PostCommentsPanel postId="post-a" currentUserId="profile-1" />,
    );

    const composer = screen.getByPlaceholderText(/escreva pro seu bairro/i);
    fireEvent.change(composer, { target: { value: "rascunho" } });

    rerender(<PostCommentsPanel postId="post-a" currentUserId="profile-1" />);

    expect(screen.getByPlaceholderText(/escreva pro seu bairro/i)).toHaveValue(
      "rascunho",
    );
  });
});
