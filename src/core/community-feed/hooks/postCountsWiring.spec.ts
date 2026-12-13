import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const adapter = read("src/core/posts/adapters/PostAdapter.ts");
const postById = read("src/core/community-feed/hooks/usePostById.ts");
const postQueries = read("src/core/posts/services/posts.queries.ts");
const commentQueries = read("src/core/comments/services/comments.queries.ts");
const postActions = read("src/core/posts/hooks/usePostActions.ts");
const groupQueries = read("src/core/community-groups/hooks/useGroupQueries.ts");
const engine = read("src/core/community-feed/hooks/territorialFeedEngine.ts");
const overview = read(
  "src/core/community-feed/components/CommunityOverviewSurface.tsx",
);

describe("contadores de post: fiação das barreiras postCounts (onda 5)", () => {
  it("PostAdapter saneia nas três conversões (comunidade, feed, serviço)", () => {
    expect(adapter).toContain("resolvePostCounts(post)");
    expect(adapter).not.toContain("likes_count: post.likes_count,");
    expect(adapter).not.toContain("likes_count: post.likes_count || 0");
  });

  it("usePostById monta a CommunityPostView com os contadores saneados", () => {
    expect(postById).toContain("...resolvePostCounts(post)");
    expect(postById).not.toContain("likes_count: post.likes_count,");
  });

  it("posts.queries saneia stats, soma de curtidas e engagement", () => {
    expect(postQueries).toContain("sanitizePostCount");
    expect(postQueries).not.toContain("(post.likes_count || 0)");
    expect(postQueries).not.toContain(
      "engagement: (post.likes_count || 0) + (post.comments_count || 0)",
    );
  });

  it("comentários: mapper não usa Math.max cru (NaN passava)", () => {
    expect(commentQueries).toContain(
      "likes_count: sanitizePostCount(row.likes_count)",
    );
    expect(commentQueries).not.toContain(
      "likes_count: Math.max(0, row.likes_count ?? 0)",
    );
  });

  it("toggles otimistas de post e de grupo usam nextLikeCount", () => {
    expect(postActions).toContain("nextLikeCount(post.likes_count, isLiked)");
    expect(groupQueries).toContain(
      "nextLikeCount(message.likes_count, isLiked)",
    );
    expect(groupQueries).toContain(
      "sanitizePostCount(Number(state.likes_count))",
    );
  });

  it("score do feed territorial e superfície pública não somam contador cru", () => {
    expect(engine).toContain("sanitizePostCount(post.likes_count)");
    expect(engine).toContain("sanitizePostCount(post.comments_count)");
    expect(overview).not.toContain("{post.likes_count ?? 0}");
    expect(overview).not.toContain("{post.comments_count ?? 0}");
  });
});
