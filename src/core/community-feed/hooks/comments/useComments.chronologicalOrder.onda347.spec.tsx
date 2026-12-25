import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/core/comments/services", () => ({
  CommentService: { getCommentsByPost: vi.fn(async () => []) },
}));

import {
  useComments,
  type CommunityComment,
} from "@/core/community-feed/hooks/comments/useComments";

function comment(id: string, createdAt: string): CommunityComment {
  return {
    id,
    post_id: "post-1",
    author_profile_id: "autor-1",
    author_name: "Vizinha",
    content: `comentário ${id}`,
    parent_id: null,
    created_at: createdAt,
    likes_count: 0,
    is_liked: false,
    replies: [],
  };
}

describe("useComments — ordem cronológica ao publicar (onda 347B)", () => {
  it("comentário novo de topo entra no fim, como na leitura do servidor (created_at crescente)", () => {
    const { result } = renderHook(() => useComments("post-1"));
    const antigo = comment("c1", "2026-12-18T10:00:00Z");
    const recente = comment("c2", "2026-12-18T11:00:00Z");
    const novo = comment("c3", "2026-12-18T12:00:00Z");

    act(() => result.current.setComments([antigo, recente]));
    act(() => result.current.addComment(novo));

    expect(result.current.comments.map((c) => c.id)).toEqual([
      "c1",
      "c2",
      "c3",
    ]);
  });

  it("resposta nova segue anexada ao fim das respostas do pai", () => {
    const { result } = renderHook(() => useComments("post-1"));
    const pai = {
      ...comment("c1", "2026-12-18T10:00:00Z"),
      replies: [comment("r1", "2026-12-18T10:30:00Z")],
    };

    act(() => result.current.setComments([pai]));
    act(() =>
      result.current.addComment(
        comment("r2", "2026-12-18T11:00:00Z"),
        "c1",
      ),
    );

    expect(result.current.comments[0].replies?.map((c) => c.id)).toEqual([
      "r1",
      "r2",
    ]);
  });

  it("adicionar o mesmo comentário duas vezes não duplica na conversa", () => {
    const { result } = renderHook(() => useComments("post-1"));
    const novo = comment("c1", "2026-12-18T10:00:00Z");

    act(() => result.current.addComment(novo));
    act(() => result.current.addComment(novo));

    expect(result.current.comments.map((c) => c.id)).toEqual(["c1"]);
  });
});
