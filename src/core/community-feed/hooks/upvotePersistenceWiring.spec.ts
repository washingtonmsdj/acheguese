import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const feed = read("src/core/community-feed/components/CommunityFeed.tsx");
const feedWithMessages = read(
  "src/core/community-feed/components/UnifiedFeedWithMessages.tsx",
);
const card = read(
  "src/core/community-feed/components/UnifiedPostCard/index.tsx",
);
const postActions = read(
  "src/core/community-feed/components/UnifiedPostCard/PostActions.tsx",
);
const postCounts = read("src/shared/utils/postCounts.ts");

describe("apoio (upvote) do post cívico do feed persiste de verdade (onda 7)", () => {
  it("CommunityFeed: handleUpvoteReport não é mais no-op — delega pro likePost real", () => {
    expect(feed).not.toContain("(_reportId: string) => {}");
    expect(feed).toContain("likePost(reportId)");
  });

  it("CommunityFeed: apoio respeita o mesmo portão da curtida (canReact)", () => {
    expect(feed).toContain('onBlockedAction?.("react")');
    const upvoteBlock = feed.slice(feed.indexOf("handleUpvoteReport"));
    expect(upvoteBlock).toContain("if (!canReact)");
  });

  it("UnifiedFeedWithMessages: like de post cívico cai no onUpvote (que agora persiste)", () => {
    expect(feedWithMessages).toContain(
      'if ((post?.type as string) === "civic_report")',
    );
    expect(feedWithMessages).toContain("onUpvote?.(postId)");
  });

  it("UnifiedPostCard: sem contador local de upvotes e sem +1 por clique", () => {
    expect(card).not.toContain("nextUpvoteCount");
    expect(card).not.toContain("setUpvotesCount");
    expect(card).not.toContain("sanitizePostCount(post.upvotes)");
  });

  it("UnifiedPostCard: handleUpvote delega pro pai ou pro like interno persistido", () => {
    expect(card).toContain("onUpvote(post.id)");
    const upvoteBlock = card.slice(card.indexOf("const handleUpvote"));
    expect(upvoteBlock).toContain("likePost()");
  });

  it("UnifiedPostCard: contador exibido do apoio é o engajamento real do post", () => {
    expect(card).toContain("upvotesCount={state.likesCount}");
  });

  it("PostActions: ativo/pressionado é o estado do usuário, não contador > 0", () => {
    expect(postActions).toContain("const isLikeActive = isLiked;");
    expect(postActions).not.toContain("upvotesCount > 0");
  });

  it("postCounts: helper increment-only aposentado, toggle real é o nextLikeCount", () => {
    expect(postCounts).not.toContain("export function nextUpvoteCount");
    expect(postCounts).toContain("export function nextLikeCount");
  });
});
