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
  InfiniteScrollTrigger: () => <div data-testid="infinite-trigger" />,
}));

import { CommunityFeed } from "./CommunityFeed";

const post = {
  id: "post-1",
  type: "discussao",
  content: "Mutirao de limpeza no sabado",
  author_name: "Moradora",
  tags: [],
};

function baseState(overrides: Record<string, unknown> = {}) {
  return {
    posts: [post],
    isLoading: false,
    isError: false,
    error: null,
    hasNextPage: true,
    isFetchingNextPage: false,
    loadMore: vi.fn(),
    refetch: vi.fn(),
    ...overrides,
  };
}

function renderFeed(props: Record<string, unknown> = {}) {
  return render(
    <CommunityFeed
      communityName="Centro"
      onOpenCreatePost={vi.fn()}
      onReportPost={vi.fn()}
      {...props}
    />,
  );
}

describe("CommunityFeed — vazio de busca/filtro nao afirma total (onda 342B)", () => {
  beforeEach(() => {
    feedState.current = baseState();
  });

  it("busca sem resultado na pagina carregada nao afirma que nao existe e oferece carregar mais", () => {
    const loadMore = vi.fn();
    feedState.current = baseState({ loadMore });

    renderFeed({ initialSearchText: "padaria" });

    expect(
      screen.getByText(
        /^Nenhuma publicação encontrada para "padaria" nas publicações já carregadas\.$/,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(/^Nenhuma publicação encontrada para "padaria"\.$/),
    ).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: /carregar mais publicações/i }),
    );
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it("busca sem resultado e sem proxima pagina continua definitiva, com limpar busca", () => {
    feedState.current = baseState({ hasNextPage: false });

    renderFeed({ initialSearchText: "padaria" });

    expect(
      screen.getByText(/^Nenhuma publicação encontrada para "padaria"\.$/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /carregar mais publicações/i }),
    ).toBeNull();
  });

  it("filtro de conversas sem item carregado nao afirma comunidade vazia", () => {
    const loadMore = vi.fn();
    feedState.current = baseState({
      posts: [{ ...post, type: "vaga", content: "Vaga de entregador" }],
      loadMore,
    });

    renderFeed({ contentMode: "discussions" });

    expect(screen.queryByText(/Ainda sem publicações em Centro/i)).toBeNull();
    expect(
      screen.getByText(/nenhuma conversa nas publicações já carregadas/i),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /carregar mais publicações/i }),
    );
    expect(loadMore).toHaveBeenCalledTimes(1);
  });
});
