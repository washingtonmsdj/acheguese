import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, MessageCirclePlus, Search, X } from "lucide-react";
import { usePostActions } from "@/core/posts/hooks";
import { useSessionContext } from "@/core/session";
import { useCommunityFeedSimple } from "@/core/community-feed/hooks/useCommunityFeed";
import type { LocationScope } from "@/core/community-feed/hooks/useFeedFilters";
import type { TerritorialFeedChannel } from "@/core/community-feed/hooks/territorialFeedEngine";
import type { TerritoryFilter } from "@/core/location";
import {
  COMMUNITY_FEED_HEADER_FILTERS,
  type CommunityFeedSortType,
} from "@/core/community-feed/utils/communityFeedTab";
import { isLaunchCommunityPostEnabled } from "@/app/config/launchScope";
import {
  filterPostsBySearchText,
  filterPostsByTag,
} from "@/core/community-feed/utils/communityFeedSearch";
import {
  ALL_POST_TYPES,
  getPostSubjects,
  getSubjectInvite,
} from "@/core/community-feed/utils/postPresentation";
import { COMMUNITY_FEED_COPY } from "@/core/community-feed/utils/communityCopy";
import type { CommunityAction } from "@/core/community-experience/access";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { InfiniteScrollTrigger } from "@/shared/components/ui/InfiniteScrollTrigger";
import type { UnifiedPost } from "@/shared/types/posts";
import type { PostType } from "@/core/posts/types";
import { UnifiedFeedWithMessages } from "./UnifiedFeedWithMessages";
import {
  consumePendingNewPost,
  subscribeNewPost,
} from "@/core/community-feed/state/newPostHighlight";
import { CommunityHill } from "./CommunityHill";
import { SubjectBand } from "./SubjectBand";
import { getPostTypeIcon } from "./postTypeIcon";
import { CommunityFeedToolbar } from "./CommunityFeedToolbar";
import { CommunityComposerEntry } from "./CommunityComposerEntry";
import { PostCardSkeleton } from "@/core/community-feed/components/PostCardSkeleton";
import { EmptyState } from "@/shared/components/EmptyState";

import { cn } from "@/shared/utils/cn";
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";

const DISCUSSION_POST_TYPES = new Set<PostType>([
  "post",
  "discussao",
  "pergunta",
  "enquete",
  "recomendacao",
  "alerta",
]);

type CommunityFeedContentMode = "feed" | "discussions";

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
  const [typeFilter, setTypeFilter] = useState(ALL_POST_TYPES);
  const subjects = useMemo(() => getPostSubjects(unifiedPosts), [unifiedPosts]);
  // Se o assunto escolhido some do mural, volta a mostrar tudo.
  const activeType = subjects.some(({ id }) => id === typeFilter)
    ? typeFilter
    : ALL_POST_TYPES;
  const activeTag = tagFilter?.trim() ? tagFilter.trim() : null;
  const searchedPosts = useMemo(
    () =>
      filterPostsBySearchText(
        filterPostsByTag(unifiedPosts, activeTag),
        searchText,
      ).filter(
        // A busca procura no mural todo, não só no assunto aberto.
        (post) =>
          isSearching ||
          activeType === ALL_POST_TYPES ||
          post.type === activeType,
      ),
    [activeTag, activeType, isSearching, searchText, unifiedPosts],
  );

  const openSubject =
    !isSearching && activeType !== ALL_POST_TYPES ? activeType : null;
  const invite = openSubject ? getSubjectInvite(openSubject) : null;

  return (
    <div
      className={cn(
        "w-full space-y-3 sm:space-y-4",
        openSubject && "community-subject",
      )}
      data-subject={openSubject ?? undefined}
      data-screen-subject={openSubject ?? undefined}
    >
      {isSearching ? null : (
        <CommunityHill
          subjects={subjects}
          activeId={openSubject}
          onSelect={(id) => setTypeFilter(id ?? ALL_POST_TYPES)}
          hasMore={Boolean(hasNextPage)}
        />
      )}

      {openSubject && invite ? (
        <SubjectBand
          subject={openSubject}
          icon={getPostTypeIcon(openSubject) ?? MessageCirclePlus}
          title={invite.title}
          description={invite.description}
          actionLabel={canCreatePost ? invite.action : undefined}
          onAction={() => onOpenCreatePost(openSubject as PostType)}
        />
      ) : canCreatePost ? (
        <CommunityComposerEntry
          communityName={communityName}
          onOpenCreatePost={onOpenCreatePost}
        />
      ) : null}

      {contentMode === "discussions" ? (
        <p className="text-sm text-muted-foreground">
          Perguntas, recomendações, enquetes e conversas entre vizinhos.
        </p>
      ) : null}
      {activeTag ? (
        <button
          type="button"
          onClick={onClearTagFilter}
          aria-label={`Limpar filtro da tag ${activeTag}`}
          className="inline-flex min-h-11 max-w-full items-center gap-2 self-start rounded-full bg-accent px-4 font-medium text-accent-foreground"
        >
          <span className="truncate">#{activeTag.replace(/^#+/, "")}</span>
          <X className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      ) : null}

      {/* Com um filtro só não há o que escolher: a linha some. */}
      {COMMUNITY_FEED_HEADER_FILTERS.length > 1 ? (
        <div
          className="flex min-w-0 flex-wrap gap-2"
          role="group"
          aria-label={COMMUNITY_FEED_COPY.headerFiltersAriaLabel}
        >
          {COMMUNITY_FEED_HEADER_FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeHeaderFilter === id}
              onClick={() => {
                setActiveHeaderFilter(id);
                onHeaderFilterChange?.(id);
              }}
              className={cn(
                "min-h-11 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                activeHeaderFilter === id
                  ? "border-primary/30 bg-accent font-semibold text-accent-foreground"
                  : "border-border bg-card text-foreground hover:border-primary/40",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      <CommunityFeedToolbar
        searchText={searchText}
        onSearchTextChange={handleSearchTextChange}
        resultsCount={searchedPosts.length}
        sort={sortType}
        onSortChange={setSortType}
        onShowAll={
          openSubject ? () => setTypeFilter(ALL_POST_TYPES) : undefined
        }
      />

      <div className="w-full" aria-busy={isLoading}>
        {isLoading ? (
          <div>
            <PostCardSkeleton />
            <PostCardSkeleton />
            <PostCardSkeleton />
          </div>
        ) : isError && posts.length === 0 ? (
          // Com posts em cache, a lista fica e o aviso vem embaixo dela.
          <Alert
            variant="destructive"
            className="border-destructive/50 bg-destructive/10"
          >
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              {COMMUNITY_FEED_COPY.errorLoadingFeedPrefix}{" "}
              {error?.message || COMMUNITY_FEED_COPY.unknownError}{" "}
              <button
                type="button"
                onClick={() => void refetch()}
                className="min-h-11 font-semibold underline underline-offset-4"
              >
                {COMMUNITY_FEED_COPY.retry}
              </button>
            </AlertDescription>
          </Alert>
        ) : searchedPosts.length === 0 ? (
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
              className="min-h-11 rounded-full border border-destructive/50 px-4 text-sm font-semibold"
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
