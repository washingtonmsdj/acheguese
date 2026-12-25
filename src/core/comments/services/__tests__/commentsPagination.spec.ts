import { beforeEach, describe, expect, it, vi } from "vitest";

const chain = {
  result: { data: [] as unknown[], error: null as unknown },
  calls: [] as Array<[string, unknown[]]>,
};

vi.mock("@/integrations/supabase", () => {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "or", "order", "limit"]) {
    query[method] = (...args: unknown[]) => {
      chain.calls.push([method, args]);
      return query;
    };
  }
  query.then = (
    resolve: (value: typeof chain.result) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(chain.result).then(resolve, reject);
  return { supabase: { from: () => query } };
});

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import {
  getCommentsByPost,
  mergeCommentPages,
} from "../comments.queries";
import type { CommentWithReplies } from "../../types";

function row(id: string, createdAt: string, parentId: string | null = null) {
  return {
    id,
    post_id: "post-1",
    author_profile_id: "author-1",
    content: `comentario ${id}`,
    parent_id: parentId,
    likes_count: 0,
    created_at: createdAt,
    updated_at: createdAt,
    profile: null,
    viewer_likes: [],
  };
}

const t = (second: number) =>
  `2026-12-17T10:00:${String(second).padStart(2, "0")}.000Z`;

beforeEach(() => {
  chain.calls = [];
  chain.result = { data: [], error: null };
});

describe("getCommentsByPost: cursor, sem congelar em 50", () => {
  it("página cheia devolve nextCursor da última linha e pede limit+1", async () => {
    chain.result = {
      data: [row("a", t(1)), row("b", t(2)), row("c", t(3))],
      error: null,
    };

    const page = await getCommentsByPost("post-1", { limit: 2 });

    expect(page.comments.map((c) => c.id).sort()).toEqual(["a", "b"]);
    expect(page.nextCursor).toBe(`${t(2)}|b`);
    expect(chain.calls).toContainEqual(["limit", [3]]);
    expect(chain.calls.filter(([m]) => m === "or")).toEqual([]);
  });

  it("última página devolve nextCursor null", async () => {
    chain.result = { data: [row("a", t(1))], error: null };

    const page = await getCommentsByPost("post-1", { limit: 50 });

    expect(page.comments).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  it("cursor filtra por (created_at, id), desempatando mesmo instante", async () => {
    chain.result = { data: [row("c", t(2))], error: null };

    await getCommentsByPost("post-1", { cursor: `${t(2)}|b` });

    expect(chain.calls).toContainEqual([
      "or",
      [`created_at.gt.${t(2)},and(created_at.eq.${t(2)},id.gt.b)`],
    ]);
    expect(chain.calls).toContainEqual([
      "order",
      ["created_at", { ascending: true }],
    ]);
    expect(chain.calls).toContainEqual([
      "order",
      ["id", { ascending: true }],
    ]);
  });

  it("cursor inválido falha fechado, sem consultar", async () => {
    await expect(
      getCommentsByPost("post-1", { cursor: "lixo|a,b" }),
    ).rejects.toThrow("Cursor de comentários inválido");
    expect(chain.calls).toEqual([]);
  });

  it("erro de leitura propaga em vez de virar lista vazia", async () => {
    chain.result = { data: [], error: new Error("rede caiu") };

    await expect(getCommentsByPost("post-1")).rejects.toThrow("rede caiu");
  });
});

describe("mergeCommentPages", () => {
  const node = (
    id: string,
    createdAt: string,
    parentId: string | null = null,
    content = id,
  ): CommentWithReplies => ({
    id,
    post_id: "post-1",
    author_profile_id: "author-1",
    content,
    parent_id: parentId,
    likes_count: 0,
    created_at: createdAt,
    updated_at: createdAt,
    replies: [],
  });

  it("resposta da página seguinte volta para o pai da página anterior", () => {
    const merged = mergeCommentPages(
      [node("pai", t(1))],
      [node("filho", t(5), "pai"), node("novo", t(6))],
    );

    expect(merged.map((c) => c.id)).toEqual(["novo", "pai"]);
    expect(merged[1].replies.map((c) => c.id)).toEqual(["filho"]);
  });

  it("deduplica por id e a página nova vence", () => {
    const merged = mergeCommentPages(
      [node("a", t(1), null, "velho")],
      [node("a", t(1), null, "novo")],
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].content).toBe("novo");
  });
});
