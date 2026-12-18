import { describe, expect, it } from "vitest";

import type { UnifiedPost } from "@/shared/types/posts";

import { rebalanceTerritorialMix } from "./territorialFeedEngine";

function post(id: string, opportunity = false): UnifiedPost {
  return {
    id,
    type: "discussao",
    author_profile_id: "autor-1",
    author_name: "Moradora",
    content: `post ${id}`,
    likes_count: 0,
    comments_count: 0,
    created_at: "2026-12-18T00:00:00.000Z",
    content_intent: opportunity ? "oportunidade" : "discussao",
  } as UnifiedPost;
}

describe("rebalanceTerritorialMix", () => {
  it("nunca descarta posts: feed só de oportunidades mantém todos", () => {
    const posts = Array.from({ length: 10 }, (_, i) => post(`opp-${i}`, true));

    const result = rebalanceTerritorialMix(posts);

    expect(result.map((p) => p.id).sort()).toEqual(
      posts.map((p) => p.id).sort(),
    );
  });

  it("nunca descarta posts acima do teto de mistura", () => {
    const posts = [
      ...Array.from({ length: 8 }, (_, i) => post(`opp-${i}`, true)),
      post("comum-1"),
      post("comum-2"),
    ];

    const result = rebalanceTerritorialMix(posts);

    expect(result).toHaveLength(posts.length);
    expect(new Set(result.map((p) => p.id)).size).toBe(posts.length);
  });

  it("reordena sem perder: excedente de oportunidades vai para o fim", () => {
    const posts = [
      post("opp-1", true),
      post("opp-2", true),
      post("opp-3", true),
      post("comum-1"),
      post("comum-2"),
      post("comum-3"),
    ];

    const result = rebalanceTerritorialMix(posts);

    expect(result.map((p) => p.id)).toEqual([
      "opp-1",
      "opp-2",
      "comum-1",
      "opp-3",
      "comum-2",
      "comum-3",
    ]);
  });
});
