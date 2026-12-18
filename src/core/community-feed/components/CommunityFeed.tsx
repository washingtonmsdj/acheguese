import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Clock3,
  Flame,
  MessageCircle,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { usePostActions } from "@/core/posts/hooks";
import { useSessionContext } from "@/core/session";
import { useCommunityFeedSimple } from "@/core/community-feed/hooks/useCommunityFeed";
import type { LocationScope } from "@/core/community-feed/hooks/useFeedFilters";
import type { TerritorialFeedChannel } from "@/core/community-feed/hooks/territorialFeedEngine";
import type { TerritoryFilter } from "@/core/location";
import {
  COMMUNITY_FEED_HEADER_FILTERS,
  COMMUNITY_FEED_SORT_FILTERS,
  type CommunityFeedSortType,
} from "@/core/community-feed/utils/communityFeedTab";
import { isLaunchCommunityPostEnabled } from "@/app/config/launchScope";
import {
  filterPostsBySearchText,
  filterPostsByTag,
} from "@/core/community-feed/utils/communityFeedSearch";
import { COMMUNITY_FEED_COPY } from "@/core/community-feed/utils/communityCopy";
import type { CommunityAction } from "@/core/community-experience/access";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { InfiniteScrollTrigger } from "@/shared/components/ui/InfiniteScrollTrigger";
import type { UnifiedPost } from "@/shared/types/posts";
import type { PostType } from "@/core/posts/types";
import { UnifiedFeedWithMessages } from "./UnifiedFeedWithMessages";
import {
  consumePendingNewPost,
  subscribeNewPost,
} from "@/core/community-feed/state/newPostHighlight";
import { CommunityComposerEntry } from "./CommunityComposerEntry";
import { PostCardSkeleton } from "@/core/community-feed/components/PostCardSkeleton";
import { EmptyState } from "@/shared/components/EmptyState";
import { MessageCirclePlus } from "lucide-react";

import { SPACING } from "@/core/community-feed/styles/communityDesignSystem";
import { getRecordValue } from "@/shared/utils/recordLookup";
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";

const SORT_ICONS: Record<CommunityFeedSortType, React.ElementType> = {
  recent: Clock3,
  popular: Flame,
  most_commented: MessageCircle,
};

const DISCUSSION_POST_TYPES = new Set<PostType>([
  "post",
  "discussao",
  "pergunta",
  "enquete",
  "recomendacao",
  "alerta",
]);

type CommunityFeedContentMode = "feed" | "discussions";

function getSortIcon(id: CommunityFeedSortType): React.ElementType {
  return getRecordValue(SORT_ICONS, id) ?? Clock3;
}

interface CommunityFeedProps {
  currentUserId?: string;
  communityId?: string;
  onPostClick?: (postId: string, post: UnifiedPost) => void;
  onCommentClick?: (postId: string) => void;
  onTagClick?: (tag: string) => void;
  onOpenCreatePost: (defaultType?: PostType) => void;
  communityName?: string;
  onDeletePost?: (postId: string) => void;
  onEditPost?: (postId: string) => void;
  onReportPost: (postId: string) => void;
  canReact?: boolean;
  canComment?: boolean;
  canSave?: boolean;
  canReport?: boolean;
  canSendMessage?: boolean;
  canCreatePost?: boolean;
  onBlockedAction?: (action: CommunityAction) => void;
  locationScope?: LocationScope;
  territoryFilter?: TerritoryFilter;
  initialHeaderFilter?: TerritorialFeedChannel;
  onHeaderFilterChange?: (filter: TerritorialFeedChannel) => void;
  contentMode?: CommunityFeedContentMode;
  initialSearchText?: string;
  onSearchTextChange?: (searchText: string) => void;
  tagFilter?: string | null;
  onClearTagFilter?: () => void;
}

export function CommunityFeed({
  currentUserId,
  communityId,
  onPostClick,
  onCommentClick,
  onTagClick,
  onOpenCreatePost,
  communityName = "sua comunidade",
  onDeletePost,
  onEditPost,
  onReportPost,
  canReact = true,
  canComment = true,
  canSave = true,
  canReport = true,
  canSendMessage = true,
  canCreatePost = false,
  onBlockedAction,
  locationScope = "city",
  territoryFilter,
  initialHeaderFilter = "para_voce",
  onHeaderFilterChange,
  contentMode = "feed",
  initialSearchText = "",
  onSearchTextChange,
  tagFilter = null,
  onClearTagFilter,
}: CommunityFeedProps) {
  const { activeProfile } = useSessionContext();
  const { likePost, savePost, sharePost } = usePostActions();
  const {
    posts,
    isLoading,
    isError,
    error,
    isFetchNextPageError,
    hasNextPage,
    isFetchingNextPage,
    loadMore,
    retryNextPage,
    refetch,
  } = useCommunityFeedSimple({ locationScope, territoryFilter });

  const [searchText, setSearchText] = useState(initialSearchText);

  useEffect(() => {
    setSearchText(initialSearchText);
  }, [initialSearchText]);

  const handleSearchTextChange = useCallback(
    (value: string) => {
      setSearchText(value);
      onSearchTextChange?.(value);
    },
    [onSearchTextChange],
  );

  const [sortType, setSortType] = useState<CommunityFeedSortType>("recent");
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [activeHeaderFilter, setActiveHeaderFilter] =
    useState<TerritorialFeedChannel>(initialHeaderFilter);
  const [highlightPostId, setHighlightPostId] = useState<string | null>(() =>
    consumePendingNewPost(),
  );

  useEffect(() => {
    setActiveHeaderFilter(initialHeaderFilter);
  }, [initialHeaderFilter]);

  useEffect(() => {
    const unsubscribe = subscribeNewPost((id) => setHighlightPostId(id));
    return unsubscribe;
  }, []);

  // Scroll + highlight visual quando o post recém-publicado aparecer no DOM.
  useEffect(() => {
    if (!highlightPostId || typeof window === "undefined") return;
    let cancelled = false;
    const start = Date.now();
    const tryHighlight = () => {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(
        `[data-feed-post-id="${CSS.escape(highlightPostId)}"]`,
      );
      if (el) {
        el.setAttribute("data-new-post", "true");
        el.classList.add(
          "ring-2",
          "ring-primary/60",
          "rounded-2xl",
          "shadow-[0_0_0_4px_hsl(var(--primary)/0.15)]",
          "transition-all",
          "duration-500",
        );
        el.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
        window.setTimeout(() => {
          el.classList.remove(
            "ring-2",
            "ring-primary/60",
            "shadow-[0_0_0_4px_hsl(var(--primary)/0.15)]",
          );
          el.removeAttribute("data-new-post");
        }, 6000);
        setHighlightPostId(null);
        return;
      }
      if (Date.now() - start < 5000) {
        window.setTimeout(tryHighlight, 200);
      } else {
        setHighlightPostId(null);
      }
    };
    tryHighlight();
    return () => {
      cancelled = true;
    };
  }, [highlightPostId]);

  const handleLike = useCallback(
    (postId: string) => {
      if (!canReact) {
        onBlockedAction?.("react");
        return;
      }

      likePost(postId);
    },
    [canReact, likePost, onBlockedAction],
  );

  const handleComment = useCallback(
    (postId: string) => {
      if (!canComment) {
        onBlockedAction?.("comment");
        return;
      }

      onCommentClick?.(postId);
    },
    [canComment, onBlockedAction, onCommentClick],
  );

  const handleSave = useCallback(
    (postId: string) => {
      if (!canSave) {
        onBlockedAction?.("save");
        return;
      }

      savePost(postId);
    },
    [canSave, onBlockedAction, savePost],
  );

  const handleShare = useCallback(
    (postId: string) => {
      sharePost(postId);
    },
    [sharePost],
  );

  const handleReport = useCallback(
    (postId: string) => {
      if (!canReport) {
        onBlockedAction?.("report");
        return;
      }

      onReportPost(postId);
    },
    [canReport, onBlockedAction, onReportPost],
  );

  const handleTagClick = useCallback(
    (tag: string) => {
      onTagClick?.(tag);
    },
    [onTagClick],
  );

  // Apoio (upvote) de post cívico do feed: o post cívico do feed é um post
  // da tabela `posts` — não existe coluna/RPC de `upvotes` pra posts, e a
  // issue cívica é outra entidade (fluxo próprio no IssueCard/useIssueSupport
  // via toggle_community_issue_support). A persistência real do apoio de um
  // post é o engajamento do post (PostEngagementService via usePostActions,
  // o mesmo caminho da curtida, com toggle e cache do feed). Antes esta
  // função era um no-op: o clique só incrementava um contador local do card
  // e nada persistia (onda 7).
  const handleUpvoteReport = useCallback(
    (reportId: string) => {
      if (!canReact) {
        onBlockedAction?.("react");
        return;
      }

      likePost(reportId);
    },
    [canReact, likePost, onBlockedAction],
  );

  const sortCriteria = useMemo(() => {
    if (sortType === "popular") return "popular";
    if (sortType === "most_commented") return "most_commented";
    return "recent";
  }, [sortType]);

  const filterType = useMemo(() => activeHeaderFilter, [activeHeaderFilter]);
  const unifiedPosts = useMemo(() => {
    const launchPosts = posts.filter(isLaunchCommunityPostEnabled);
    const visiblePosts =
      contentMode === "discussions"
        ? launchPosts.filter((post) => DISCUSSION_POST_TYPES.has(post.type))
        : launchPosts;

    return visiblePosts.map((post) => ({
      ...post,
      type: post.type as UnifiedPost["type"],
      author_name: (post as { author_name?: string }).author_name ?? "Morador",
      tags: (post as { tags?: string[] }).tags ?? [],
    }));
  }, [contentMode, posts]);

  const isSearching = searchText.trim().length > 0;
  const activeTag = tagFilter?.trim() ? tagFilter.trim() : null;
  const searchedPosts = useMemo(
    () =>
      filterPostsBySearchText(
        filterPostsByTag(unifiedPosts, activeTag),
        searchText,
      ),
    [activeTag, searchText, unifiedPosts],
  );

  if (isLoading) {
    return (
      <div className={SPACING.sectionGap}>
        <PostCardSkeleton />
        <PostCardSkeleton />
        <PostCardSkeleton />
      </div>
    );
  }

  // Tela de erro total so sem nenhum post carregado. Com posts em cache,
  // erro de proxima pagina/revalidacao mantem a lista e oferece retry
  // inline (abaixo) — a lista nao some por uma falha de paginacao.
  if (isError && posts.length === 0) {
    return (
      <Alert
        variant="destructive"
        className="border-destructive/50 bg-destructive/10"
      >
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          {COMMUNITY_FEED_COPY.errorLoadingFeedPrefix}{" "}
          {error?.message || COMMUNITY_FEED_COPY.unknownError}{" "}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
          >
            {COMMUNITY_FEED_COPY.retry}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="w-full space-y-4">
      {canCreatePost ? (
        <CommunityComposerEntry
          communityName={communityName}
          onOpenCreatePost={onOpenCreatePost}
          className="border-territory-border bg-territory-surface shadow-territory-highlight"
        />
      ) : null}

      <div className="rounded-territory-highlight border border-territory-border bg-territory-surface p-3 shadow-territory-highlight md:p-4">
        <div className="mb-3 flex min-w-0 items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={searchText}
              onChange={(event) => handleSearchTextChange(event.target.value)}
              placeholder={COMMUNITY_FEED_COPY.searchPlaceholder}
              aria-label={COMMUNITY_FEED_COPY.searchAriaLabel}
              className="min-h-11 w-full min-w-0 rounded-full border border-border/60 bg-muted/40 py-2 pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary/40"
            />
          </div>
          {isSearching ? (
            <button
              type="button"
              onClick={() => handleSearchTextChange("")}
              aria-label={COMMUNITY_FEED_COPY.clearSearchAriaLabel}
              className="flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-border hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <X className="h-3.5 w-3.5" />
              {COMMUNITY_FEED_COPY.clearSearchLabel}
            </button>
          ) : null}
        </div>
        <p role="status" aria-live="polite" className="sr-only">
          {isSearching
            ? `${searchedPosts.length} publicações encontradas para "${searchText.trim()}"${
                hasNextPage ? " nas publicações já carregadas" : ""
              }`
            : ""}
        </p>
        {activeTag ? (
          <div className="mb-3 flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
              #{activeTag.replace(/^#+/, "")}
            </span>
            <button
              type="button"
              onClick={onClearTagFilter}
              aria-label={`Limpar filtro da tag ${activeTag}`}
              className="flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-border hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <X className="h-3.5 w-3.5" />
              Limpar tag
            </button>
          </div>
        ) : null}
        {contentMode === "discussions" ? (
          <div className="mb-3 border-b border-border/60 pb-3">
            <h2 className="text-sm font-semibold text-foreground">
              Conversas do bairro
            </h2>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Perguntas, recomendações, enquetes e conversas entre vizinhos.
            </p>
          </div>
        ) : null}
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div
            className="flex min-w-0 flex-wrap gap-2"
            role="tablist"
            aria-label={COMMUNITY_FEED_COPY.headerFiltersAriaLabel}
          >
            {COMMUNITY_FEED_HEADER_FILTERS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeHeaderFilter === id}
                onClick={() => {
                  setActiveHeaderFilter(id);
                  onHeaderFilterChange?.(id);
                }}
                className={`flex min-h-9 min-w-0 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors ${
                  activeHeaderFilter === id
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border/60 bg-muted/40 text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setFiltersExpanded((current) => !current)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/40 text-muted-foreground transition-colors hover:border-border hover:text-foreground"
            aria-label={COMMUNITY_FEED_COPY.adjustFiltersAriaLabel}
            aria-expanded={filtersExpanded}
            aria-controls="community-feed-sort-options"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        <div
          id="community-feed-sort-options"
          className={`${filtersExpanded ? "mt-3 flex" : "hidden"} min-w-0 flex-wrap gap-2 border-t border-border/60 pt-3 sm:mt-3 sm:flex`}
          aria-label={COMMUNITY_FEED_COPY.sortAriaLabel}
        >
          {COMMUNITY_FEED_SORT_FILTERS.map(({ id, label }) => {
            const Icon = getSortIcon(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSortType(id)}
                className={`flex min-h-9 min-w-0 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors ${
                  sortType === id
                    ? "border-foreground/20 bg-foreground/10 text-foreground"
                    : "border-border/60 bg-muted/40 text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="w-full">
        {searchedPosts.length === 0 ? (
          isSearching ? (
            // A busca textual filtra só as páginas já carregadas: com
            // próxima página pendente, vazio aqui não é "não existe" —
            // o título qualifica o escopo e a ação busca além da página
            // (limpar a busca continua no botão do campo acima).
            <EmptyState
              icon={Search}
              title={
                hasNextPage
                  ? `Nenhuma publicação encontrada para "${searchText.trim()}" nas publicações já carregadas.`
                  : `Nenhuma publicação encontrada para "${searchText.trim()}".`
              }
              description={COMMUNITY_FEED_COPY.searchEmptyDescription}
              action={
                hasNextPage
                  ? {
                      label: isFetchingNextPage
                        ? "Carregando mais publicações..."
                        : "Carregar mais publicações",
                      onClick: loadMore,
                    }
                  : {
                      label: COMMUNITY_FEED_COPY.clearSearchLabel,
                      onClick: () => handleSearchTextChange(""),
                    }
              }
            />
          ) : posts.length > 0 || hasNextPage ? (
            // Há publicações carregadas (filtradas pelo modo) ou páginas
            // pendentes: afirmar comunidade vazia seria falso.
            <EmptyState
              icon={MessageCirclePlus}
              title={
                contentMode === "discussions"
                  ? "Nenhuma conversa nas publicações já carregadas."
                  : `Nenhuma publicação visível nas já carregadas de ${communityName}.`
              }
              description={
                hasNextPage
                  ? "Pode haver publicações em páginas ainda não carregadas deste território."
                  : "As publicações carregadas não entram neste fluxo."
              }
              action={
                hasNextPage
                  ? {
                      label: isFetchingNextPage
                        ? "Carregando mais publicações..."
                        : "Carregar mais publicações",
                      onClick: loadMore,
                    }
                  : undefined
              }
            />
          ) : activeTag ? (
            <EmptyState
              icon={Search}
              title={`Nenhuma publicação carregada com #${activeTag.replace(/^#+/, "")}.`}
              description="O filtro vale para as publicações já carregadas neste feed. Limpe a tag para ver tudo de novo."
              action={
                onClearTagFilter
                  ? { label: "Limpar tag", onClick: onClearTagFilter }
                  : undefined
              }
            />
          ) : (
            <EmptyState
              icon={MessageCirclePlus}
              title={`Ainda sem publicações em ${communityName}.`}
              description="Seja o primeiro morador a compartilhar algo por aqui — uma dica, um alerta ou uma pergunta."
              action={
                onOpenCreatePost && canCreatePost
                  ? { label: "Publicar no bairro", onClick: onOpenCreatePost }
                  : undefined
              }
            />
          )
        ) : (
          <UnifiedFeedWithMessages
            civicReports={[]}
            communityPosts={searchedPosts}
            currentUserId={currentUserId}
            communityId={communityId}
            sortCriteria={sortCriteria}
            filterType={filterType}
            userLocation={{
              location_id: activeProfile?.locationId ?? null,
            }}
            onLike={handleLike}
            onComment={handleComment}
            onShare={handleShare}
            onSave={handleSave}
            onReport={handleReport}
            onUpvote={handleUpvoteReport}
            onPostClick={onPostClick}
            onDelete={onDeletePost}
            onEdit={onEditPost}
            onTagClick={handleTagClick}
            canSendMessage={canSendMessage}
            onBlockedSendMessage={() => onBlockedAction?.("send_message")}
          />
        )}
      </div>

      {isError && posts.length > 0 ? (
        <Alert
          variant="destructive"
          className="border-destructive/50 bg-destructive/10"
        >
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="flex flex-wrap items-center gap-3">
            <span>
              {isFetchNextPageError
                ? "Não foi possível carregar mais publicações."
                : "Não foi possível atualizar o feed. Mostrando as publicações já carregadas."}
            </span>
            <button
              type="button"
              onClick={() => {
                if (isFetchNextPageError) {
                  retryNextPage();
                } else {
                  void refetch();
                }
              }}
              className="min-h-9 rounded-full border border-destructive/50 px-3 text-xs font-semibold"
            >
              Tentar novamente
            </button>
          </AlertDescription>
        </Alert>
      ) : null}

      <InfiniteScrollTrigger
        onLoadMore={loadMore}
        hasMore={!!hasNextPage && !isFetchNextPageError}
        isLoading={isFetchingNextPage}
      />
    </div>
  );
}
