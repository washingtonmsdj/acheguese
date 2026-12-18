import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const feedState = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

vi.mock("@/core/community-feed/hooks/useCommunityFeed", () => ({
  useCommunityFeedSimple: () => feedState.current,
}));
vi.mock("@/core/posts/hooks", () => ({
  usePostActions: () => ({
    likePost: vi.fn(),
    savePost: vi.fn(),
    sharePost: vi.fn(),
  }),
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { locationId: "loc-1" } }),
}));
vi.mock("@/app/config/launchScope", () => ({
  isLaunchCommunityPostEnabled: () => true,
  isLaunchCommunityFeedChannelEnabled: () => true,
  isLaunchSurfaceEnabled: () => true,
}));
vi.mock("./UnifiedFeedWithMessages", () => ({
  UnifiedFeedWithMessages: ({
    communityPosts,
  }: {
    communityPosts: Array<{ id: string; content: string }>;
  }) => (
    <div>
      {communityPosts.map((post) => (
        <article key={post.id}>{post.content}</article>
      ))}
    </div>
  ),
}));
vi.mock("@/shared/components/ui/InfiniteScrollTrigger", () => ({
  InfiniteScrollTrigger: ({ hasMore }: { hasMore: boolean }) => (
    <div data-testid="infinite-trigger" data-has-more={String(hasMore)} />
  ),
}));

import { CommunityFeed } from "./CommunityFeed";

const post = {
  id: "post-1",
  type: "discussao",
  content: "Post ja carregado do bairro",
  author_name: "Moradora",
  tags: [],
};

function baseState(overrides: Record<string, unknown> = {}) {
  return {
    posts: [post],
    isLoading: false,
    isError: false,
    error: null,
    isFetchNextPageError: false,
    hasNextPage: true,
    isFetchingNextPage: false,
    loadMore: vi.fn(),
    retryNextPage: vi.fn(),
    refetch: vi.fn(),
    ...overrides,
  };
}

describe("CommunityFeed — erro de paginacao nao apaga o feed (onda 317B)", () => {
  beforeEach(() => {
    feedState.current = baseState();
  });

  it("mantem posts carregados e oferece retry da pagina que falhou", () => {
    const retryNextPage = vi.fn();
    feedState.current = baseState({
      isError: true,
      error: new Error("57014"),
      isFetchNextPageError: true,
      retryNextPage,
    });

    render(
      <CommunityFeed
        communityName="Centro"
        onOpenCreatePost={vi.fn()}
        onReportPost={vi.fn()}
      />,
    );

    expect(screen.getByText("Post ja carregado do bairro")).toBeTruthy();
    expect(
      screen.getByText(/Não foi possível carregar mais publicações/i),
    ).toBeTruthy();
    // Sentinel pausado: sem loop martelando o backend apos o erro.
    expect(
      screen.getByTestId("infinite-trigger").getAttribute("data-has-more"),
    ).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(retryNextPage).toHaveBeenCalledTimes(1);
  });

  it("erro de revalidacao com posts mantem a lista e retry refaz a consulta", () => {
    const refetch = vi.fn();
    feedState.current = baseState({
      isError: true,
      error: new Error("rede"),
      isFetchNextPageError: false,
      refetch,
    });

    render(
      <CommunityFeed
        communityName="Centro"
        onOpenCreatePost={vi.fn()}
        onReportPost={vi.fn()}
      />,
    );

    expect(screen.getByText("Post ja carregado do bairro")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("erro inicial sem posts continua sendo tela de erro, nunca vazio", () => {
    feedState.current = baseState({
      posts: [],
      isError: true,
      error: new Error("falha inicial"),
      hasNextPage: false,
    });

    render(
      <CommunityFeed
        communityName="Centro"
        onOpenCreatePost={vi.fn()}
        onReportPost={vi.fn()}
      />,
    );

    expect(screen.getByText(/falha inicial/i)).toBeTruthy();
    expect(screen.queryByText(/Ainda sem publicações/i)).toBeNull();
  });
});
