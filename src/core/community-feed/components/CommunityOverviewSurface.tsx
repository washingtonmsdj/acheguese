import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Heart,
  Home,
  LayoutGrid,
  MapPin,
  Newspaper,
  MessageCircle,
  Send,
  Store,
  Tag,
  UserPlus,
  UtensilsCrossed,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import {
  buildBusinessHref,
  buildCommunityViewHref,
  formatCount,
  getCommunityTitle,
  getEventDateParts,
  getPublicPostAuthor,
  normalizeCategoryLabel,
} from "./communityOverviewHelpers";
import {
  isLaunchCommunityPostEnabled,
  isLaunchSurfaceEnabled,
  type LaunchSurfaceKey,
} from "@/app/config/launchScope";
import { useAdDelivery, SponsoredAdCard } from "@/core/business/promotions";
import { useBusinessUrls } from "@/core/business/hooks/useBusinessUrls";
import { ClassifiedUrlService } from "@/core/classifieds/services/ClassifiedUrlService";
import { useCommunityFeedSimple } from "@/core/community-feed/hooks/useCommunityFeed";
import { CommunityComposerEntry } from "@/core/community-feed/components/CommunityComposerEntry";
import { ImageGallery } from "@/core/community-feed/components/ImageGallery";
import {
  CommunityGroupsService,
  type GroupRow,
} from "@/core/community-groups/services/CommunityGroupsService";
import type { CommunityFeedSortType } from "@/core/community-feed/utils/communityFeedTab";
import { filterPostsBySearchText } from "@/core/community-feed/utils/communityFeedSearch";
import { sanitizePostCount } from "@/shared/utils/postCounts";
import {
  LandingFeaturedService,
  type FeaturedBusiness,
  type FeaturedClassified,
  type FeaturedService,
} from "@/core/landing/services/LandingFeaturedService";
import {
  isTerritoryFilterReady,
  territoryFilterKey,
} from "@/core/location/hooks/useTerritoryFilter";
import type { TerritoryFilter } from "@/core/location";
import { resolveAvatarSource } from "@/shared/media/avatarSource";
import { useFriendlyModuleUrls } from "@/core/routing/hooks/useFriendlyModuleUrls";
import { useCommunityUrls } from "@/core/routing/hooks/useCommunityUrls";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import type { TerritorialCommunityProfile } from "@/core/community-experience/types";
import type { PostType } from "@/core/posts/types";
import {
  ALL_POST_TYPES,
  formatPostAge,
  getAvatarTint,
  getPostSubjects,
  getSubjectInvite,
} from "@/core/community-feed/utils/postPresentation";
import { getGroupSubject } from "@/shared/constants/groupTaxonomy";
import { CommunityHill } from "./CommunityHill";
import { SubjectBand } from "./SubjectBand";
import { getPostTypeIcon } from "./postTypeIcon";
import { CommunityFeedToolbar } from "./CommunityFeedToolbar";
import { PostCardSkeleton } from "./PostCardSkeleton";
import { PostBadges, PostSeal } from "./UnifiedPostCard/PostBadges";
import "@/core/community-feed/styles/communityIdentity.css";
import {
  isCommunitySocialView,
  type CommunityOverviewSection,
  type CommunityOverviewView,
} from "@/core/community-feed/navigation";
import { getPublicPostPreview } from "@/core/posts/utils/publicPostContent";
import { shareLink, sharePost } from "@/core/posts/utils/postShare";
import { eventRuntimeService, type PublicEvent } from "@/core/community-events";
import { Button } from "@/shared/components/ui/button";
import { SafeImage } from "@/shared/components/security/SafeImage";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import { cn } from "@/shared/utils/cn";
import { formatBrlNoCents } from "@/shared/utils/currency";

type CommunityOverviewMode = "public" | "member";

export interface CommunityOverviewSurfaceProps {
  resolved?: ResolvedTerritory;
  territoryName: string;
  territoryFilter: TerritoryFilter;
  onRequireLogin: () => void;
  loginHref: string;
  communityId?: string | null;
  communityProfile?: TerritorialCommunityProfile | null;
  mode?: CommunityOverviewMode;
  canCreatePost?: boolean;
  onOpenCreatePost?: (defaultType?: PostType) => void;
  activeView?: CommunityOverviewView;
  onViewChange?: (view: CommunityOverviewView) => void;
  activeSection?: CommunityOverviewSection;
  /** Troca o nome fixo por um controle, como a escolha de bairro, cidade e rua. */
  titleControl?: React.ReactNode;
  initialSearchText?: string;
  onSearchTextChange?: (searchText: string) => void;
  children?: React.ReactNode;
}

interface ModuleLink {
  key: string;
  label: string;
  href?: string;
  icon: React.ElementType;
  isActive?: boolean;
  surface?: LaunchSurfaceKey;
  view?: CommunityOverviewView;
}

const HEADER_ICON_BUTTON =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-territory-ink transition-colors hover:bg-territory-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-territory-focus";

const COMMUNITY_FEED_CONTEXT_SHORTCUTS = [
  { view: "feed", label: "Mural" },
  { view: "groups", label: "Grupos" },
  { view: "discussions", label: "Conversas" },
] as const satisfies ReadonlyArray<{
  view: "feed" | "groups" | "discussions";
  label: string;
}>;

type CommunityFeedContextTab =
  (typeof COMMUNITY_FEED_CONTEXT_SHORTCUTS)[number]["view"];

function isOverviewViewLaunchEnabled(view: CommunityOverviewView): boolean {
  switch (view) {
    case "business":
      return isLaunchSurfaceEnabled("business");
    case "services":
      return isLaunchSurfaceEnabled("services");
    case "classifieds":
      return isLaunchSurfaceEnabled("classifieds");
    case "gastronomy":
      return isLaunchSurfaceEnabled("gastronomy");
    default:
      return true;
  }
}

function EventPreviewItem({ event }: { event: PublicEvent }) {
  const dateParts = getEventDateParts(event.date);

  return (
    <article
      className="community-subject flex min-w-0 items-center gap-3 py-3"
      data-subject="evento"
    >
      <span className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-accent text-primary">
        <span className="text-lg font-semibold leading-5">{dateParts.day}</span>
        <span className="text-xs leading-4">
          {dateParts.month.toLowerCase()}
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-base font-medium leading-5 text-territory-ink">
          {event.title}
        </p>
        <p className="mt-0.5 line-clamp-2 text-sm leading-5 text-territory-muted">
          {[dateParts.time, event.location].filter(Boolean).join(". ")}
        </p>
      </div>
    </article>
  );
}

function getGroupMembersCount(group: GroupRow): number {
  if (typeof group.members_count === "string") {
    return sanitizePostCount(Number(group.members_count));
  }

  if (Array.isArray(group.members_count) && group.members_count[0]) {
    return sanitizePostCount(group.members_count[0].count);
  }

  return sanitizePostCount(group.members_count);
}

function GroupPreviewItem({ group, href }: { group: GroupRow; href: string }) {
  const membersCount = getGroupMembersCount(group);

  return (
    <Link
      to={href}
      data-subject={getGroupSubject(group.category)}
      className="community-subject flex min-w-0 items-center gap-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-focus"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <Users className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-medium leading-5 text-territory-ink">
          {group.name}
        </span>
        <span className="mt-0.5 block truncate text-sm leading-5 text-territory-muted">
          {normalizeCategoryLabel(group.category)}, {formatCount(membersCount)}{" "}
          {membersCount === 1 ? "membro" : "membros"}
        </span>
      </span>
      <ChevronRight
        className="h-5 w-5 shrink-0 text-territory-muted"
        aria-hidden="true"
      />
    </Link>
  );
}

type DiscussionPreviewPost = {
  id: string;
  type?: string | null;
  content?: string | null;
  created_at?: string | null;
  likes_count?: number | null;
  comments_count?: number | null;
  author_name?: string | null;
  author_role?: string | null;
  avatar_url?: string | null;
  title?: string | null;
  summary?: string | null;
  images?: string[] | null;
  image_url?: string | null;
  author_profile?: {
    name?: string | null;
    avatar_url?: string | null;
  } | null;
};

function getPublicPostRole(post: DiscussionPreviewPost): string {
  return post.author_role?.trim() || "Morador";
}

function getPublicPostAvatar(post: DiscussionPreviewPost): string | null {
  if (post.avatar_url?.trim()) return post.avatar_url;
  const record = post as DiscussionPreviewPost & {
    author?: { avatar_url?: string | null } | null;
  };
  return (
    record.author_profile?.avatar_url?.trim() ||
    record.author?.avatar_url?.trim() ||
    null
  );
}

function getPublicPostImages(post: DiscussionPreviewPost): string[] {
  const images = Array.isArray(post.images)
    ? post.images.filter((image): image is string => typeof image === "string")
    : [];
  if (images.length > 0) return images.slice(0, 4);
  return post.image_url ? [post.image_url] : [];
}

function getPublicPostTitle(post: DiscussionPreviewPost): string {
  return post.title?.trim() || getPublicPostPreview(post.content, 120);
}

function getPublicPostSummary(post: DiscussionPreviewPost): string | null {
  return post.summary?.trim() || null;
}

function getPostEngagement(post: DiscussionPreviewPost): number {
  return (
    sanitizePostCount(post.comments_count) * 2 +
    sanitizePostCount(post.likes_count)
  );
}

const PUBLIC_POST_ACTION =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-sm tabular-nums text-territory-ink/80 transition-colors hover:bg-territory-raised hover:text-territory-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-focus";

/** A publicação vista por quem ainda não entrou: mesma cara do cartão do morador. */
function PublicPostArticle({
  post,
  onRequireLogin,
  onShare,
}: {
  post: DiscussionPreviewPost;
  onRequireLogin: () => void;
  onShare: (postId: string) => void;
}) {
  const author = getPublicPostAuthor(post);
  const avatarUrl = resolveAvatarSource(getPublicPostAvatar(post));
  const summary = getPublicPostSummary(post);
  const postImages = getPublicPostImages(post);
  const commentsCount = sanitizePostCount(post.comments_count);
  const likesCount = sanitizePostCount(post.likes_count);

  return (
    <article
      id={`post-${post.id}`}
      tabIndex={-1}
      data-feed-post-id={post.id}
      className="scroll-mt-20 border-t border-territory-border pb-1 pt-3.5 [contain-intrinsic-size:0_320px] [content-visibility:auto] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-territory-focus"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="relative shrink-0">
          <span
            className="community-avatar flex h-[2.375rem] w-[2.375rem] shrink-0 items-center justify-center overflow-hidden rounded-full text-[0.9375rem] font-semibold"
            data-tint={getAvatarTint(author)}
          >
            {avatarUrl ? (
              <SafeImage
                src={avatarUrl}
                alt=""
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <span aria-hidden="true">{author.charAt(0).toUpperCase()}</span>
            )}
          </span>
          <PostSeal postType={post.type ?? "discussao"} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] font-medium leading-5 text-territory-ink">
            {author}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm leading-5 text-territory-muted">
            <PostBadges postType={post.type ?? "discussao"} />
            <span>
              {getPublicPostRole(post)}, {formatPostAge(post.created_at)}
            </span>
          </div>
        </div>
      </div>
      <h3
        className={cn(
          "mt-1.5 break-words text-base leading-6 text-territory-ink",
          post.title?.trim() ? "font-semibold" : "font-normal",
        )}
      >
        {getPublicPostTitle(post)}
      </h3>
      {summary ? (
        <p className="mt-1 text-sm leading-5 text-territory-muted">{summary}</p>
      ) : null}
      {postImages.length > 0 ? (
        <ImageGallery images={postImages} className="mt-3" />
      ) : null}
      <div className="-ml-2.5 mt-1 flex items-center">
        <button
          type="button"
          onClick={onRequireLogin}
          className={PUBLIC_POST_ACTION}
          aria-label={`Entrar para curtir. ${likesCount} curtidas`}
        >
          <Heart className="h-5 w-5" aria-hidden="true" />
          {likesCount}
        </button>
        <button
          type="button"
          onClick={onRequireLogin}
          className={PUBLIC_POST_ACTION}
          aria-label={`Entrar para comentar. ${commentsCount} comentários`}
        >
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          {commentsCount}
        </button>
        <button
          type="button"
          onClick={() => onShare(post.id)}
          className={PUBLIC_POST_ACTION}
          aria-label="Compartilhar publicação"
        >
          <Send className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

function DiscussionPreviewItem({
  post,
  onSelectPost,
}: {
  post: DiscussionPreviewPost;
  onSelectPost: (postId: string) => void;
}) {
  const repliesCount = sanitizePostCount(post.comments_count);

  // O artigo alvo (`#post-<id>`) só existe na aba Feed; nas abas/vistas de
  // discussões uma âncora pura era link morto. O clique troca para o Feed e
  // só então rola até a publicação (ver handleSelectDiscussionPost).
  return (
    <button
      type="button"
      onClick={() => onSelectPost(post.id)}
      className="block w-full py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-territory-focus"
    >
      <span className="line-clamp-2 text-base leading-6 text-territory-ink">
        {getPublicPostPreview(post.content, 120)}
      </span>
      <span className="mt-0.5 block text-sm leading-5 text-territory-muted">
        {repliesCount === 1 ? "1 resposta" : `${repliesCount} respostas`},{" "}
        {formatPostAge(post.created_at)}
      </span>
    </button>
  );
}

function SurfacePanel({
  children,
  className,
  id,
}: {
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      className={cn(
        "rounded-[1.25rem] border border-territory-border bg-territory-surface p-4 text-territory-ink",
        id &&
          "scroll-mt-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/70",
        className,
      )}
    >
      {children}
    </section>
  );
}

function SectionHeader({
  title,
  actionHref,
  actionLabel,
}: {
  title: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-lg font-medium text-territory-ink">{title}</h2>
      {actionHref && actionLabel ? (
        <Link
          to={actionHref}
          className="-my-2 inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-territory-brand transition-colors hover:text-territory-brand-strong"
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}

function CommunityFeedContextNavigation({
  activeContextTab,
  onContextTabChange,
  controls,
}: {
  activeContextTab: CommunityFeedContextTab;
  onContextTabChange: (tab: CommunityFeedContextTab) => void;
  controls: string;
}) {
  return (
    <div
      data-follow-subject=""
      className="community-subject -mx-4 flex min-w-0 justify-around border-b border-territory-border px-4 sm:mx-0 sm:justify-start sm:gap-6 sm:px-0"
      role="group"
      aria-label="Partes da comunidade"
    >
      {COMMUNITY_FEED_CONTEXT_SHORTCUTS.map(({ view, label }) => (
        <button
          key={view}
          type="button"
          data-community-feed-shortcut={view}
          onClick={() => onContextTabChange(view)}
          aria-pressed={activeContextTab === view}
          className={cn(
            "relative inline-flex min-h-12 items-center justify-center px-0.5 text-base font-medium transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-transparent hover:text-territory-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-territory-focus",
            activeContextTab === view
              ? "text-territory-brand after:bg-territory-brand"
              : "text-territory-muted",
          )}
          aria-controls={controls}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// Erro != vazio (onda 287B): falha de leitura de uma previa do overview
// mostra alerta + retry, nunca o estado vazio. Com lista ja carregada,
// a lista fica (stale) e o alerta avisa que pode estar desatualizada.
// Unificado na integracao: grupos (285B) usam este mesmo componente.
function CommunityOverviewErrorState({
  subject,
  hasItems,
  isRetrying,
  onRetry,
}: {
  subject: string;
  hasItems: boolean;
  isRetrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-destructive/10 px-4 py-2 text-[0.9375rem] text-destructive"
    >
      <span>
        {hasItems
          ? `Não foi possível atualizar ${subject}. A lista pode estar desatualizada.`
          : `Não foi possível carregar ${subject}. Isso não significa que a lista esteja vazia.`}
      </span>
      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className="min-h-11 shrink-0 rounded-full px-3 font-semibold underline underline-offset-4 transition-colors hover:bg-destructive/15 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isRetrying ? "Tentando..." : "Tentar novamente"}
      </button>
    </div>
  );
}

function CommunityGroupsPreview({
  id,
  className,
  groups,
  loading,
  error = false,
  isRetrying = false,
  onRetry,
  actionHref,
  groupHref,
  itemLimit,
}: {
  id: string;
  className?: string;
  groups: GroupRow[];
  loading: boolean;
  error?: boolean;
  isRetrying?: boolean;
  onRetry?: () => void;
  actionHref: string;
  groupHref: (group: GroupRow) => string;
  itemLimit?: number;
}) {
  const visibleGroups = groups.slice(0, itemLimit);

  return (
    <SurfacePanel id={id} className={className}>
      <SectionHeader
        title="Grupos da comunidade"
        actionHref={actionHref}
        actionLabel="Ver todos"
      />
      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].slice(0, itemLimit ?? 4).map((index) => (
            <div
              key={index}
              className="h-14 animate-pulse rounded-xl bg-territory-raised"
            />
          ))}
        </div>
      ) : (
        <>
          {error && onRetry ? (
            <CommunityOverviewErrorState
              subject="os grupos"
              hasItems={visibleGroups.length > 0}
              isRetrying={isRetrying}
              onRetry={onRetry}
            />
          ) : null}
          {visibleGroups.length > 0 ? (
            <div className="space-y-2">
              {visibleGroups.map((group) => (
                <GroupPreviewItem
                  key={group.id}
                  group={group}
                  href={groupHref(group)}
                />
              ))}
            </div>
          ) : error ? null : (
            <p className="text-sm leading-5 text-territory-muted">
              Nenhum grupo ativo neste território.
            </p>
          )}
        </>
      )}
    </SurfacePanel>
  );
}

function CommunityDiscussionsPreview({
  id,
  className,
  title = "Discussões em alta",
  posts,
  loading,
  error = false,
  isRetrying = false,
  onRetry,
  itemLimit,
  onSelectPost,
}: {
  id: string;
  className?: string;
  title?: string;
  posts: DiscussionPreviewPost[];
  loading: boolean;
  error?: boolean;
  isRetrying?: boolean;
  onRetry?: () => void;
  itemLimit?: number;
  onSelectPost: (postId: string) => void;
}) {
  const visiblePosts = posts.slice(0, itemLimit);

  return (
    <SurfacePanel id={id} className={className}>
      <SectionHeader title={title} />
      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].slice(0, itemLimit ?? 4).map((index) => (
            <div
              key={index}
              className="h-11 animate-pulse rounded-xl bg-territory-raised"
            />
          ))}
        </div>
      ) : (
        <>
          {error && onRetry ? (
            <CommunityOverviewErrorState
              subject="as conversas"
              hasItems={visiblePosts.length > 0}
              isRetrying={isRetrying}
              onRetry={onRetry}
            />
          ) : null}
          {visiblePosts.length > 0 ? (
            <div className="space-y-2">
              {visiblePosts.map((post) => (
                <DiscussionPreviewItem key={post.id} post={post} onSelectPost={onSelectPost} />
              ))}
            </div>
          ) : error ? null : (
            <p className="text-sm leading-5 text-territory-muted">
              Nenhuma discussão em alta agora.
            </p>
          )}
        </>
      )}
    </SurfacePanel>
  );
}

function CommunityModulePreview({
  icon: Icon,
  title,
  description,
  countLabel,
  actionHref,
  actionLabel,
  loading,
  isEmpty,
  emptyMessage,
  error = false,
  errorSubject,
  isRetrying = false,
  onRetry,
  children,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  countLabel: string;
  actionHref: string;
  actionLabel: string;
  loading: boolean;
  isEmpty: boolean;
  emptyMessage: string;
  error?: boolean;
  errorSubject: string;
  isRetrying?: boolean;
  onRetry?: () => void;
  children: React.ReactNode;
}) {
  return (
    <SurfacePanel
      className="overflow-hidden p-0"
      id={`preview-${title.toLowerCase()}`}
    >
      <div className="flex min-w-0 items-start gap-3 border-b border-territory-border px-3 py-3 sm:px-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-territory-brand/12 text-territory-brand">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-base font-semibold text-territory-ink">
              {title}
            </h2>
            <span className="text-xs font-medium text-territory-brand">
              {countLabel}
            </span>
          </div>
          <p className="mt-1 text-sm leading-5 text-territory-muted">
            {description}
          </p>
        </div>
      </div>

      <div className="p-2 sm:p-3">
        {loading ? (
          <div
            className="space-y-2"
            aria-label={`Carregando ${title.toLowerCase()}`}
          >
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="h-[4.75rem] animate-pulse rounded-xl bg-territory-raised"
              />
            ))}
          </div>
        ) : (
          <>
            {error && onRetry ? (
              <CommunityOverviewErrorState
                subject={errorSubject}
                hasItems={!isEmpty}
                isRetrying={isRetrying}
                onRetry={onRetry}
              />
            ) : null}
            {isEmpty ? (
              error ? null : (
                <p className="rounded-xl border border-dashed border-territory-border px-3 py-8 text-center text-sm text-territory-muted">
                  {emptyMessage}
                </p>
              )
            ) : (
              <div className="space-y-2">{children}</div>
            )}
          </>
        )}
      </div>

      <div className="border-t border-territory-border p-3">
        <Link
          to={actionHref}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-territory-brand/25 bg-territory-brand/10 px-4 text-sm font-semibold text-territory-brand transition-colors hover:bg-territory-brand/15 hover:text-territory-brand-strong"
        >
          {actionLabel}
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </SurfacePanel>
  );
}

function BusinessPreviewRow({
  business,
  href,
}: {
  business: FeaturedBusiness;
  href: string | null;
}) {
  const logoSource = resolveMediaAssetSource(business.logo_url);
  const content = (
    <>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-territory-border bg-category-business/12 text-category-business">
        {logoSource ? (
          <SafeImage
            src={logoSource}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <Store className="h-5 w-5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase text-category-business">
          Negócio local
          {business.is_verified ? (
            <BadgeCheck className="h-3.5 w-3.5" aria-label="Verificada" />
          ) : null}
        </span>
        <strong className="mt-0.5 block truncate text-sm font-semibold text-territory-ink">
          {business.name}
        </strong>
        <span className="block truncate text-xs text-territory-muted">
          {normalizeCategoryLabel(business.category)}
          {business.rating > 0
            ? ` · ${business.rating.toFixed(1).replace(".", ",")}`
            : ""}
        </span>
      </span>
      {href ? (
        <ChevronRight className="h-4 w-4 shrink-0 text-territory-muted" />
      ) : null}
    </>
  );

  return href ? (
    <Link
      to={href}
      className="flex min-h-[4.75rem] min-w-0 items-center gap-3 rounded-xl border border-territory-border bg-territory-raised px-3 py-2 transition-colors hover:border-territory-brand/25 hover:bg-territory-brand/5"
    >
      {content}
    </Link>
  ) : (
    <div className="flex min-h-[4.75rem] min-w-0 items-center gap-3 rounded-xl border border-territory-border bg-territory-raised px-3 py-2">
      {content}
    </div>
  );
}

function ServicePreviewRow({ service }: { service: FeaturedService }) {
  const logoSource = resolveMediaAssetSource(service.logo_url);
  return (
    <article className="flex min-h-[4.75rem] min-w-0 items-center gap-3 rounded-xl border border-territory-border bg-territory-raised px-3 py-2">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-territory-border bg-category-discussion/12 text-category-discussion">
        {logoSource ? (
          <SafeImage
            src={logoSource}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <Wrench className="h-5 w-5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-xs font-semibold uppercase text-category-discussion">
          Serviço local
          {service.is_verified ? (
            <BadgeCheck className="h-3.5 w-3.5" aria-label="Verificado" />
          ) : null}
        </span>
        <strong className="mt-0.5 block truncate text-sm font-semibold text-territory-ink">
          {service.name}
        </strong>
        <span className="block truncate text-xs text-territory-muted">
          {normalizeCategoryLabel(service.category)} ·{" "}
          {service.price_range ?? "A combinar"}
        </span>
      </span>
    </article>
  );
}

function ClassifiedPreviewRow({ item }: { item: FeaturedClassified }) {
  const href = ClassifiedUrlService.buildPublicUrl(item);
  const content = (
    <>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-territory-border bg-category-classified/12 text-category-classified">
        {item.photos[0] ? (
          <SafeImage
            src={item.photos[0]}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <Tag className="h-5 w-5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-xs font-semibold uppercase text-category-classified">
          Classificado local
        </span>
        <strong className="mt-0.5 block truncate text-sm font-semibold text-territory-ink">
          {item.titulo}
        </strong>
        <span className="block truncate text-xs text-territory-muted">
          {normalizeCategoryLabel(item.category)} ·{" "}
          {formatBrlNoCents(item.price)}
        </span>
      </span>
      {href ? (
        <ChevronRight className="h-4 w-4 shrink-0 text-territory-muted" />
      ) : null}
    </>
  );

  return href ? (
    <Link
      to={href}
      className="flex min-h-[4.75rem] min-w-0 items-center gap-3 rounded-xl border border-territory-border bg-territory-raised px-3 py-2 transition-colors hover:border-territory-brand/25 hover:bg-territory-brand/5"
    >
      {content}
    </Link>
  ) : (
    <div className="flex min-h-[4.75rem] min-w-0 items-center gap-3 rounded-xl border border-territory-border bg-territory-raised px-3 py-2">
      {content}
    </div>
  );
}

function ModuleNavLink({
  item,
  className,
  labelClassName,
  onViewChange,
  onNavigate,
}: {
  item: ModuleLink;
  className: string;
  labelClassName?: string;
  onViewChange: (view: CommunityOverviewView) => void;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const view = item.view;
  const content = (
    <>
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span
        className={cn(
          "min-w-0 leading-none",
          labelClassName ?? "max-w-full truncate",
        )}
      >
        {item.label}
      </span>
    </>
  );

  if (view) {
    return (
      <button
        type="button"
        className={className}
        data-community-nav-item={item.key}
        onClick={() => onViewChange(view)}
        aria-pressed={item.isActive}
        aria-controls="community-primary-content"
      >
        {content}
      </button>
    );
  }

  if (item.href?.startsWith("#")) {
    return (
      <a
        href={item.href}
        className={className}
        data-community-nav-item={item.key}
        aria-current={item.isActive ? "page" : undefined}
        onClick={onNavigate}
      >
        {content}
      </a>
    );
  }

  if (!item.href) {
    // Item sem view nem href não tem destino: não fingir link para "#".
    return (
      <span
        className={className}
        data-community-nav-item={item.key}
        aria-disabled="true"
      >
        {content}
      </span>
    );
  }

  return (
    <Link
      to={item.href}
      className={className}
      data-community-nav-item={item.key}
      aria-current={item.isActive ? "page" : undefined}
      onClick={onNavigate}
    >
      {content}
    </Link>
  );
}

function EmptyCommunityState({
  icon: Icon,
  title,
  description,
  ctaHref,
  ctaLabel,
  onRetry,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  ctaHref?: string;
  ctaLabel?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-territory-border bg-territory-raised px-3 py-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-territory-brand/12 text-territory-brand">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-territory-ink">{title}</p>
          <p className="mt-1 text-sm leading-5 text-territory-muted">
            {description}
          </p>
          {ctaHref && ctaLabel ? (
            <Link
              to={ctaHref}
              className="mt-3 inline-flex min-h-8 items-center rounded-lg border border-territory-border bg-territory-surface px-3 text-xs font-semibold text-territory-brand transition-colors hover:bg-territory-brand/10"
            >
              {ctaLabel}
            </Link>
          ) : null}
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex min-h-8 items-center rounded-lg border border-territory-border bg-territory-surface px-3 text-xs font-semibold text-territory-brand transition-colors hover:bg-territory-brand/10"
            >
              Tentar novamente
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function CommunityOverviewSurface({
  resolved,
  territoryName,
  territoryFilter,
  onRequireLogin,
  loginHref,
  communityId = null,
  communityProfile = null,
  mode = "public",
  canCreatePost = false,
  onOpenCreatePost,
  activeView,
  onViewChange,
  activeSection,
  titleControl,
  initialSearchText = "",
  onSearchTextChange,
  children,
}: CommunityOverviewSurfaceProps) {
  const routeLocation = useLocation();
  const moduleUrls = useFriendlyModuleUrls();
  const communityUrls = useCommunityUrls(resolved);
  const businessUrls = useBusinessUrls(resolved);
  const filterReady = isTerritoryFilterReady(territoryFilter);
  const filterKey = territoryFilterKey(territoryFilter);
  const communityTitle = getCommunityTitle(territoryName, communityProfile);
  const fallbackLocationId =
    territoryFilter.scope === "location" ? territoryFilter.location_id : null;
  const fullEventsEnabled = isLaunchSurfaceEnabled("events");
  const communityEventsPreviewEnabled = isLaunchSurfaceEnabled(
    "communityEventsPreview",
  );
  const [feedContextTab, setFeedContextTab] =
    useState<CommunityFeedContextTab>("feed");
  const [postSort, setPostSort] = useState<CommunityFeedSortType>("popular");
  const [feedSearchText, setFeedSearchText] = useState(initialSearchText);

  useEffect(() => {
    setFeedSearchText(initialSearchText);
  }, [initialSearchText]);

  const handleFeedSearchTextChange = useCallback(
    (value: string) => {
      setFeedSearchText(value);
      onSearchTextChange?.(value);
    },
    [onSearchTextChange],
  );
  const isFeedSearching = feedSearchText.trim().length > 0;
  const [sectionsExpanded, setSectionsExpanded] = useState(false);
  const [internalView, setInternalView] =
    useState<CommunityOverviewView>("feed");
  const sectionsId = React.useId();
  const requestedView = activeView ?? internalView;
  const selectedView = isOverviewViewLaunchEnabled(requestedView)
    ? requestedView
    : "feed";
  const isEmbeddedModule = Boolean(
    children && activeSection && !isCommunitySocialView(activeSection),
  );
  const handleViewChange = useCallback(
    (view: CommunityOverviewView) => {
      if (!isOverviewViewLaunchEnabled(view)) return;
      if (activeView === undefined) setInternalView(view);
      if (view === "feed") setFeedContextTab("feed");
      onViewChange?.(view);
      setSectionsExpanded(false);
    },
    [activeView, onViewChange],
  );
  // Na visita, as abas trocam a prévia no lugar. Com o mural do morador montado
  // (children) ou em uma vista própria, elas mudam a vista da página.
  const tabsChangeView = Boolean(children) || selectedView !== "feed";
  const handleModuleNavigate = useCallback(() => {
    setSectionsExpanded(false);
  }, []);
  const handleFeedContextTabChange = useCallback(
    (tab: CommunityFeedContextTab) => {
      setFeedContextTab(tab);
    },
    [],
  );
  const [pendingDiscussionPostId, setPendingDiscussionPostId] = useState<
    string | null
  >(null);
  const handleSelectDiscussionPost = useCallback(
    (postId: string) => {
      setPendingDiscussionPostId(postId);
      handleViewChange("feed");
    },
    [handleViewChange],
  );

  useEffect(() => {
    const targetId = routeLocation.hash.replace(/^#/, "");
    if (!targetId) return;

    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      if (!target) return;

      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      target.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
      target.focus({ preventScroll: true });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [routeLocation.hash]);

  const {
    posts,
    isLoading,
    isError,
    hasNextPage,
    isFetchingNextPage,
    isRefetching: refetchingFeed,
    loadMore,
    refetch: refetchFeed,
  } = useCommunityFeedSimple({
    locationScope: "neighborhood",
    territoryFilter,
    limit: children ? 6 : 12,
    enabled:
      !isEmbeddedModule &&
      (selectedView === "discussions" ||
        (selectedView === "feed" && feedContextTab !== "groups")),
  });

  const visiblePosts = useMemo(
    () => posts.filter(isLaunchCommunityPostEnabled),
    [posts],
  );

  const {
    data: stats,
    isLoading: loadingStats,
    isError: statsError,
  } = useQuery({
    queryKey: ["community-overview", "territory-stats", filterKey],
    queryFn: () => LandingFeaturedService.getTerritoryStats(territoryFilter),
    enabled: filterReady,
    staleTime: 5 * 60 * 1000,
  });

  const {
    data: businesses = [],
    isLoading: loadingBusinesses,
    isError: businessesError,
    isRefetching: refetchingBusinesses,
    refetch: refetchBusinesses,
  } = useQuery({
    queryKey: [
      "community-overview",
      "featured-businesses",
      communityId ? `community:${communityId}` : `territory:${filterKey}`,
    ],
    queryFn: () =>
      LandingFeaturedService.getCommunityFeaturedBusinesses(
        communityId,
        territoryFilter,
        4,
      ),
    enabled: filterReady && !isEmbeddedModule && selectedView === "business",
    staleTime: 5 * 60 * 1000,
  });

  const {
    data: services = [],
    isLoading: loadingServices,
    isError: servicesError,
    isRefetching: refetchingServices,
    refetch: refetchServices,
  } = useQuery({
    queryKey: [
      "community-overview",
      "featured-services",
      communityId ? `community:${communityId}` : `territory:${filterKey}`,
    ],
    queryFn: () =>
      LandingFeaturedService.getCommunityFeaturedServices(
        communityId,
        territoryFilter,
        4,
      ),
    enabled:
      isLaunchSurfaceEnabled("services") &&
      filterReady &&
      !isEmbeddedModule &&
      selectedView === "services",
    staleTime: 5 * 60 * 1000,
  });

  const {
    data: classifieds = [],
    isLoading: loadingClassifieds,
    isError: classifiedsError,
    isRefetching: refetchingClassifieds,
    refetch: refetchClassifieds,
  } = useQuery({
    queryKey: [
      "community-overview",
      "featured-classifieds",
      communityId ? `community:${communityId}` : `territory:${filterKey}`,
    ],
    queryFn: () =>
      LandingFeaturedService.getCommunityFeaturedClassifieds(
        communityId,
        territoryFilter,
        4,
      ),
    enabled: filterReady && !isEmbeddedModule && selectedView === "classifieds",
    staleTime: 5 * 60 * 1000,
  });

  const {
    data: gastronomy = [],
    isLoading: loadingGastronomy,
    isError: gastronomyError,
    isRefetching: refetchingGastronomy,
    refetch: refetchGastronomy,
  } = useQuery({
    queryKey: [
      "community-overview",
      "featured-gastronomy",
      communityId ? `community:${communityId}` : `territory:${filterKey}`,
    ],
    queryFn: () =>
      LandingFeaturedService.getCommunityFeaturedGastronomyBusinesses(
        communityId,
        territoryFilter,
        4,
      ),
    enabled:
      isLaunchSurfaceEnabled("gastronomy") &&
      filterReady &&
      !isEmbeddedModule &&
      selectedView === "gastronomy",
    staleTime: 5 * 60 * 1000,
  });

  const {
    data: eventsPreviewPage,
    isLoading: loadingEventsPreview,
    isError: eventsError,
    isRefetching: refetchingEvents,
    refetch: refetchEvents,
  } = useQuery(
    {
      queryKey: ["community-overview", "events-preview", filterKey],
      queryFn: () =>
        eventRuntimeService.getEventsPage({
          upcoming: true,
          statuses: ["upcoming", "ongoing"],
          territoryFilter,
          page: 0,
          pageSize: 3,
        }),
      enabled:
        filterReady &&
        communityEventsPreviewEnabled &&
        !isEmbeddedModule &&
        selectedView === "feed",
      staleTime: 5 * 60 * 1000,
    },
  );

  const previewEvents = eventsPreviewPage?.items ?? [];
  const eventsPreviewTotal =
    eventsPreviewPage?.totalCount ?? previewEvents.length;

  const {
    data: groupsPage,
    isLoading: loadingGroups,
    isError: groupsError,
    isRefetching: refetchingGroups,
    refetch: refetchGroups,
  } = useQuery({
    queryKey: ["community-overview", "groups", filterKey],
    queryFn: () =>
      CommunityGroupsService.getGroupsPage({
        territoryFilter,
        limit: 4,
        sortBy: "populares",
      }),
    enabled:
      filterReady &&
      !isEmbeddedModule &&
      (selectedView === "groups" || selectedView === "feed"),
    staleTime: 5 * 60 * 1000,
  });

  const previewGroups = groupsPage?.items ?? [];
  const displayPosts: DiscussionPreviewPost[] = useMemo(
    () => filterPostsBySearchText(visiblePosts, feedSearchText),
    [feedSearchText, visiblePosts],
  );
  const displayBusinesses = businesses;
  const displayServices = services;
  const displayClassifieds = classifieds;
  const displayGastronomy = gastronomy;
  const displayEvents = previewEvents;
  const displayEventsTotal = eventsPreviewTotal;
  const displayGroups = previewGroups;
  const displayPostCount = displayPosts.length;
  const displayLoadingFeed = isLoading;
  const displayFeedError = isError;
  const displayLoadingBusinesses = loadingBusinesses;
  const displayLoadingServices = loadingServices;
  const displayLoadingClassifieds = loadingClassifieds;
  const displayLoadingGastronomy = loadingGastronomy;
  const displayLoadingEvents = loadingEventsPreview;
  const displayLoadingGroups = loadingGroups;
  const displayGroupsError = groupsError;
  const displayRetryingGroups = refetchingGroups;
  const displayRetryGroups = useCallback(() => {
    void refetchGroups();
  }, [refetchGroups]);
  // Erro != vazio (287B): cada previa expoe erro/retry proprios; contagem
  // de stats desconhecida (carregando ou erro sem dado) vira "—", nunca
  // 0 nem o tamanho truncado da previa afirmado como total.
  const displayRetryFeed = useCallback(() => {
    void refetchFeed();
  }, [refetchFeed]);
  const statsCountLabel = useCallback(
    (value: number | undefined, suffix: string) =>
      value !== undefined
        ? `${formatCount(value)} ${suffix}`
        : loadingStats || statsError
          ? `— ${suffix}`
          : null,
    [loadingStats, statsError],
  );
  const displayHasNextPage = hasNextPage;
  const displayIsFetchingNextPage = isFetchingNextPage;
  const sortedDisplayPosts = useMemo(() => {
    const posts = [...displayPosts];
    const newestFirst = (
      left: DiscussionPreviewPost,
      right: DiscussionPreviewPost,
    ) => {
      const leftTime = left.created_at
        ? new Date(left.created_at).getTime()
        : 0;
      const rightTime = right.created_at
        ? new Date(right.created_at).getTime()
        : 0;
      return rightTime - leftTime;
    };

    if (postSort === "recent") return posts.sort(newestFirst);

    if (postSort === "most_commented") {
      return posts.sort(
        (left, right) =>
          sanitizePostCount(right.comments_count) -
            sanitizePostCount(left.comments_count) || newestFirst(left, right),
      );
    }

    return posts.sort(
      (left, right) =>
        getPostEngagement(right) - getPostEngagement(left) ||
        newestFirst(left, right),
    );
  }, [displayPosts, postSort]);
  const [typeFilter, setTypeFilter] = useState(ALL_POST_TYPES);
  const subjects = useMemo(() => getPostSubjects(visiblePosts), [visiblePosts]);
  const activeType =
    !isFeedSearching && subjects.some(({ id }) => id === typeFilter)
      ? typeFilter
      : ALL_POST_TYPES;
  const openSubject = activeType === ALL_POST_TYPES ? null : activeType;
  const openInvite = openSubject ? getSubjectInvite(openSubject) : null;
  const shownPosts =
    activeType === ALL_POST_TYPES
      ? sortedDisplayPosts
      : sortedDisplayPosts.filter((post) => post.type === activeType);
  const trendingDiscussions = useMemo(
    () =>
      [...displayPosts]
        .sort((a, b) => getPostEngagement(b) - getPostEngagement(a))
        .slice(0, 4),
    [displayPosts],
  );

  // Completa o clique numa discussão: o artigo só monta na aba Feed, então a
  // rolagem espera a troca de vista/aba renderizar a publicação alvo.
  useEffect(() => {
    if (!pendingDiscussionPostId) return;
    if (selectedView !== "feed" || feedContextTab !== "feed") return;
    if (!displayPosts.some((post) => post.id === pendingDiscussionPostId)) {
      setPendingDiscussionPostId(null);
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(`post-${pendingDiscussionPostId}`);
      if (!target) return;
      const reduceMotion = window.matchMedia?.(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      target.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
      target.focus({ preventScroll: true });
      setPendingDiscussionPostId(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingDiscussionPostId, selectedView, feedContextTab, displayPosts]);

  const { campaign } = useAdDelivery("sidebar_widget", {
    fallbackLocationId,
    enabled: filterReady && !isEmbeddedModule && selectedView === "feed",
  });

  const moduleLinks = useMemo<ModuleLink[]>(() => {
    const links: ModuleLink[] = [
      {
        key: "feed",
        label: "Comunidade",
        icon: Home,
        href: isEmbeddedModule
          ? buildCommunityViewHref(communityUrls.feed, "feed")
          : undefined,
        view: isEmbeddedModule ? undefined : "feed",
        isActive: activeSection
          ? activeSection === "feed"
          : selectedView === "feed",
      },
      {
        key: "business",
        label: "Empresas",
        icon: Building2,
        href: isEmbeddedModule ? moduleUrls.business : undefined,
        view: isEmbeddedModule ? undefined : "business",
        surface: "business",
        isActive:
          activeSection === "business" ||
          (!activeSection && selectedView === "business"),
      },
      {
        key: "services",
        label: "Serviços",
        icon: Wrench,
        href: isEmbeddedModule ? moduleUrls.services : undefined,
        view: isEmbeddedModule ? undefined : "services",
        surface: "services",
        isActive:
          activeSection === "services" ||
          (!activeSection && selectedView === "services"),
      },
      {
        key: "classifieds",
        label: "Classificados",
        icon: Tag,
        href: isEmbeddedModule ? moduleUrls.classifieds : undefined,
        view: isEmbeddedModule ? undefined : "classifieds",
        surface: "classifieds",
        isActive:
          activeSection === "classifieds" ||
          (!activeSection && selectedView === "classifieds"),
      },
      {
        key: "gastronomy",
        label: "Gastronomia",
        icon: UtensilsCrossed,
        href: isEmbeddedModule ? moduleUrls.gastronomy : undefined,
        view: isEmbeddedModule ? undefined : "gastronomy",
        surface: "gastronomy",
        isActive:
          activeSection === "gastronomy" ||
          (!activeSection && selectedView === "gastronomy"),
      },
      {
        key: "map",
        label: "Mapa",
        href: moduleUrls.map,
        icon: MapPin,
        surface: "map",
        isActive: activeSection === "map",
      },
      {
        key: "events",
        label: "Eventos",
        href: isEmbeddedModule ? `${communityUrls.feed}#eventos` : "#eventos",
        icon: CalendarDays,
        surface: "communityEventsPreview",
      },
      {
        key: "communication",
        label: "Comunicação",
        href: communityUrls.communication,
        icon: Newspaper,
        surface: "communityCommunication",
        isActive: activeSection === "communication",
      },
    ];
    return links.filter(
      (item) => !item.surface || isLaunchSurfaceEnabled(item.surface),
    );
  }, [
    moduleUrls.business,
    moduleUrls.classifieds,
    moduleUrls.gastronomy,
    moduleUrls.map,
    moduleUrls.services,
    activeSection,
    communityUrls.feed,
    communityUrls.communication,
    isEmbeddedModule,
    selectedView,
  ]);

  const handleShareCommunity = useCallback(() => {
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${window.location.pathname}`
        : "";

    // SSOT shareLink: falha de share/clipboard avisa (nunca clique morto nem
    // rejeição não tratada); sem share/clipboard, mostra o link p/ cópia manual.
    void shareLink({
      url: shareUrl,
      title: communityTitle,
      copiedMessage: "Link copiado",
      errorMessage: "Não foi possível compartilhar a comunidade",
      manualCopyMessage: "Copie o link da comunidade",
    });
  }, [communityTitle]);

  const handleSharePost = useCallback(
    (postId: string) => {
      void sharePost({ postId, title: communityTitle });
    },
    [communityTitle],
  );

  const handleOpenComposer = useCallback(
    (defaultType?: PostType) => {
      if (mode === "member" && onOpenCreatePost) {
        onOpenCreatePost(defaultType);
        return;
      }

      onRequireLogin();
    },
    [mode, onOpenCreatePost, onRequireLogin],
  );

  const hasAside =
    !isEmbeddedModule &&
    selectedView === "feed" &&
    ((communityEventsPreviewEnabled && displayEvents.length > 0) ||
      displayGroups.length > 0);

  return (
    <div
      className="community-scope min-h-[100dvh] w-full bg-background text-territory-ink"
      data-community-overview="community-first"
      data-community-state="active"
    >
      <main
        className={cn(
          "mx-auto w-full min-w-0 px-4 pb-6 pt-1 sm:px-6 sm:pt-6",
          hasAside
            ? "max-w-[41.75rem] xl:grid xl:max-w-[66.5rem] xl:grid-cols-[minmax(0,38.75rem)_minmax(0,1fr)] xl:gap-x-14"
            : "max-w-[41.75rem]",
        )}
      >
        <header
          data-community-header="true"
          className="relative flex min-h-12 min-w-0 items-center gap-1 sm:mb-2 xl:col-span-2"
        >
          <h1 className="min-w-0 flex-1 text-[1.375rem] font-medium leading-tight tracking-[-0.01em] text-territory-ink sm:text-2xl">
            {titleControl ?? (
              <span className="line-clamp-2 leading-[1.2]">
                {communityTitle}
              </span>
            )}
          </h1>
          {mode === "public" ? (
            <Link
              to={loginHref}
              className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-primary px-5 text-[0.9375rem] font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Participar
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleShareCommunity}
              aria-label="Convidar amigos"
              className={HEADER_ICON_BUTTON}
            >
              <UserPlus
                className="h-[1.375rem] w-[1.375rem]"
                aria-hidden="true"
              />
            </button>
          )}
          {moduleLinks.length > 1 ? (
            <button
              type="button"
              data-community-sections-trigger="true"
              onClick={() => setSectionsExpanded((current) => !current)}
              aria-label="Outras partes do bairro"
              aria-expanded={sectionsExpanded}
              aria-controls={sectionsId}
              className={cn(HEADER_ICON_BUTTON, "-mr-2.5")}
            >
              {sectionsExpanded ? (
                <X className="h-[1.375rem] w-[1.375rem]" aria-hidden="true" />
              ) : (
                <LayoutGrid
                  className="h-[1.375rem] w-[1.375rem]"
                  aria-hidden="true"
                />
              )}
            </button>
          ) : null}
          {sectionsExpanded ? (
            <nav
              id={sectionsId}
              data-community-sections-menu="true"
              aria-label="Outras partes do bairro"
              className="absolute right-0 top-full z-30 mt-1 w-64 max-w-full rounded-2xl border border-territory-border bg-territory-surface p-1.5 shadow-xl shadow-black/10"
            >
              {moduleLinks.map((item) => (
                <ModuleNavLink
                  key={item.key}
                  item={item}
                  onViewChange={handleViewChange}
                  onNavigate={handleModuleNavigate}
                  className={cn(
                    "flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl px-3 text-base transition-colors hover:bg-territory-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-territory-focus",
                    item.isActive
                      ? "font-medium text-territory-brand"
                      : "text-territory-ink",
                  )}
                />
              ))}
            </nav>
          ) : null}
        </header>

        <div
          id="community-primary-content"
          className={cn("min-w-0")}
          aria-live="polite"
          data-community-module-content={
            isEmbeddedModule ? activeSection : undefined
          }
        >
          <div className="min-w-0 space-y-3">
            {!isEmbeddedModule && !isCommunitySocialView(selectedView) ? (
              <button
                type="button"
                onClick={() => handleViewChange("feed")}
                className="-ml-1.5 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-base font-medium text-territory-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-focus"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                Voltar ao mural
              </button>
            ) : null}
            {!isEmbeddedModule && isCommunitySocialView(selectedView) ? (
              <CommunityFeedContextNavigation
                activeContextTab={
                  tabsChangeView ? selectedView : feedContextTab
                }
                onContextTabChange={
                  tabsChangeView ? handleViewChange : handleFeedContextTabChange
                }
                controls={
                  tabsChangeView
                    ? "community-primary-content"
                    : "community-feed-context-panel"
                }
              />
            ) : null}
            {selectedView === "feed" ? (
              children ? (
                children
              ) : (
                <>
                  {canCreatePost ? (
                    <CommunityComposerEntry
                      id="feed"
                      communityName={communityTitle}
                      onOpenCreatePost={handleOpenComposer}
                    />
                  ) : null}

                  <div
                    id="community-feed-context-panel"
                    className="space-y-3"
                    data-community-feed-context-panel={feedContextTab}
                  >
                    {feedContextTab === "feed" ? (
                      <>
                        <div
                          className={cn(
                            "space-y-3",
                            openSubject && "community-subject",
                          )}
                          data-subject={openSubject ?? undefined}
                          data-screen-subject={openSubject ?? undefined}
                        >
                          {isFeedSearching ? null : (
                            <CommunityHill
                              subjects={subjects}
                              activeId={openSubject}
                              onSelect={(id) =>
                                setTypeFilter(id ?? ALL_POST_TYPES)
                              }
                              hasMore={Boolean(displayHasNextPage)}
                            />
                          )}
                          {openSubject && openInvite ? (
                            <SubjectBand
                              subject={openSubject}
                              icon={
                                getPostTypeIcon(openSubject) ?? MessageCircle
                              }
                              title={openInvite.title}
                              description={openInvite.description}
                              actionLabel={openInvite.action}
                              onAction={onRequireLogin}
                            />
                          ) : null}
                          <CommunityFeedToolbar
                            searchText={feedSearchText}
                            onSearchTextChange={handleFeedSearchTextChange}
                            resultsCount={displayPosts.length}
                            sort={postSort}
                            onSortChange={setPostSort}
                            onShowAll={
                              openSubject
                                ? () => setTypeFilter(ALL_POST_TYPES)
                                : undefined
                            }
                          />
                          {displayFeedError && !displayLoadingFeed ? (
                            <div className="mt-3">
                              <CommunityOverviewErrorState
                                subject="as publicações"
                                hasItems={displayPosts.length > 0}
                                isRetrying={refetchingFeed}
                                onRetry={displayRetryFeed}
                              />
                            </div>
                          ) : null}
                          {displayLoadingFeed ? (
                            <div>
                              <PostCardSkeleton />
                              <PostCardSkeleton />
                            </div>
                          ) : displayPosts.length === 0 && displayFeedError ? null : displayPosts.length === 0 ? (
                            <p className="px-3 py-10 text-center text-base text-territory-muted">
                              {isFeedSearching
                                ? `Nenhuma publicação encontrada para "${feedSearchText.trim()}" nas publicações já carregadas deste território.`
                                : "Nenhuma publicação pública encontrada neste território."}
                            </p>
                          ) : (
                            <div>
                              {shownPosts.map((post) => (
                                <PublicPostArticle
                                  key={post.id}
                                  post={post}
                                  onRequireLogin={onRequireLogin}
                                  onShare={handleSharePost}
                                />
                              ))}
                            </div>
                          )}

                          {displayHasNextPage ? (
                            <div className="mt-4 flex justify-center">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={loadMore}
                                disabled={displayIsFetchingNextPage}
                                className="min-h-11 rounded-xl px-5 text-base"
                              >
                                {displayIsFetchingNextPage
                                  ? "Carregando..."
                                  : "Carregar mais"}
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      </>
                    ) : feedContextTab === "groups" ? (
                      <CommunityGroupsPreview
                        id="feed-groups-tab"
                        className="border-0 p-0"
                        groups={displayGroups}
                        loading={displayLoadingGroups}
                        error={displayGroupsError}
                        isRetrying={displayRetryingGroups}
                        onRetry={displayRetryGroups}
                        actionHref={communityUrls.groups}
                        groupHref={(group) =>
                          communityUrls.groupDetail(group.id)
                        }
                      />
                    ) : (
                      <CommunityDiscussionsPreview
                        id="feed-discussions-tab"
                        className="border-0 p-0"
                        title="Conversas da comunidade"
                        posts={trendingDiscussions}
                        loading={displayLoadingFeed}
                        error={displayFeedError}
                        isRetrying={refetchingFeed}
                        onRetry={displayRetryFeed}
                        onSelectPost={handleSelectDiscussionPost}
                      />
                    )}
                  </div>
                </>
              )
            ) : selectedView === "groups" ? (
              (children ?? (
                <SurfacePanel id="groups-view" className="border-0 p-0">
                  <div className="mb-4 flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-territory-ink">
                        Grupos da comunidade
                      </h2>
                      <p className="mt-1 text-sm leading-5 text-territory-muted">
                        Conversas organizadas por interesses e necessidades
                        locais.
                      </p>
                    </div>
                    {mode === "public" ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={onRequireLogin}
                        className="shrink-0 rounded-xl border-territory-brand/30 bg-territory-brand/10 text-xs text-territory-brand-strong hover:bg-territory-brand/15 hover:text-territory-ink"
                      >
                        Participar
                      </Button>
                    ) : null}
                  </div>
                  {displayLoadingGroups ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {[0, 1, 2, 3].map((index) => (
                        <div
                          key={index}
                          className="h-16 animate-pulse rounded-xl border border-territory-border bg-territory-raised"
                        />
                      ))}
                    </div>
                  ) : (
                    <>
                      {displayGroupsError ? (
                        <CommunityOverviewErrorState
                          subject="os grupos"
                          hasItems={displayGroups.length > 0}
                          isRetrying={displayRetryingGroups}
                          onRetry={displayRetryGroups}
                        />
                      ) : null}
                      {displayGroups.length > 0 ? (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {displayGroups.map((group) => (
                            <GroupPreviewItem
                              key={group.id}
                              group={group}
                              href={communityUrls.groupDetail(group.id)}
                            />
                          ))}
                        </div>
                      ) : displayGroupsError ? null : (
                        <EmptyCommunityState
                          icon={Users}
                          title="Nenhum grupo ativo"
                          description="Os primeiros grupos desta comunidade aparecerão aqui assim que forem publicados."
                        />
                      )}
                    </>
                  )}
                </SurfacePanel>
              ))
            ) : selectedView === "discussions" ? (
              (children ?? (
                <div className="space-y-3">
                  {canCreatePost ? (
                    <CommunityComposerEntry
                      communityName={communityTitle}
                      onOpenCreatePost={handleOpenComposer}
                    />
                  ) : null}
                  <SurfacePanel id="discussions-view" className="border-0 p-0">
                    <div className="mb-4">
                      <h2 className="text-base font-semibold text-territory-ink">
                        Conversas da comunidade
                      </h2>
                      <p className="mt-1 text-sm leading-5 text-territory-muted">
                        Perguntas, recomendações e assuntos com participação dos
                        moradores.
                      </p>
                    </div>
                    {displayLoadingFeed ? (
                      <div className="space-y-2">
                        {[0, 1, 2, 3].map((index) => (
                          <div
                            key={index}
                            className="h-14 animate-pulse rounded-xl border border-territory-border bg-territory-raised"
                          />
                        ))}
                      </div>
                    ) : (
                      <>
                        {displayFeedError ? (
                          <CommunityOverviewErrorState
                            subject="as conversas"
                            hasItems={trendingDiscussions.length > 0}
                            isRetrying={refetchingFeed}
                            onRetry={displayRetryFeed}
                          />
                        ) : null}
                        {trendingDiscussions.length > 0 ? (
                          <div className="divide-y divide-territory-border">
                            {displayPosts.map((post) => (
                              <DiscussionPreviewItem
                                key={post.id}
                                post={post}
                                onSelectPost={handleSelectDiscussionPost}
                              />
                            ))}
                          </div>
                        ) : displayFeedError ? null : (
                          <EmptyCommunityState
                            icon={MessageCircle}
                            title="Nenhuma conversa publicada"
                            description="As conversas públicas desta comunidade aparecerão aqui."
                          />
                        )}
                      </>
                    )}
                  </SurfacePanel>
                </div>
              ))
            ) : selectedView === "business" ? (
              <CommunityModulePreview
                icon={Building2}
                title="Empresas da comunidade"
                description="Negócios ativos e verificados que atendem este território."
                countLabel={statsCountLabel(stats?.businesses, "locais") ?? `${formatCount(displayBusinesses.length)} locais`}
                actionHref={moduleUrls.business}
                actionLabel="Ver todas as empresas"
                loading={displayLoadingBusinesses}
                error={businessesError}
                errorSubject="as empresas"
                isRetrying={refetchingBusinesses}
                onRetry={() => void refetchBusinesses()}
                isEmpty={displayBusinesses.length === 0}
                emptyMessage="Nenhuma empresa ativa cadastrada nesta comunidade."
              >
                {displayBusinesses.map((business) => (
                  <BusinessPreviewRow
                    key={business.id}
                    business={business}
                    href={buildBusinessHref(business, businessUrls.canonical)}
                  />
                ))}
              </CommunityModulePreview>
            ) : selectedView === "services" ? (
              <CommunityModulePreview
                icon={Wrench}
                title="Serviços da comunidade"
                description="Prestadores disponíveis para necessidades locais e recorrentes."
                countLabel={statsCountLabel(stats?.services, "prestadores") ?? `${formatCount(displayServices.length)} prestadores`}
                actionHref={moduleUrls.services}
                actionLabel="Ver todos os serviços"
                loading={displayLoadingServices}
                error={servicesError}
                errorSubject="os serviços"
                isRetrying={refetchingServices}
                onRetry={() => void refetchServices()}
                isEmpty={displayServices.length === 0}
                emptyMessage="Nenhum prestador ativo encontrado nesta comunidade."
              >
                {displayServices.map((service) => (
                  <ServicePreviewRow key={service.id} service={service} />
                ))}
              </CommunityModulePreview>
            ) : selectedView === "classifieds" ? (
              <CommunityModulePreview
                icon={Tag}
                title="Classificados da comunidade"
                description="Itens anunciados por pessoas e negócios deste território."
                countLabel={statsCountLabel(stats?.classifieds, "ativos") ?? `${formatCount(displayClassifieds.length)} ativos`}
                actionHref={moduleUrls.classifieds}
                actionLabel="Ver todos os classificados"
                loading={displayLoadingClassifieds}
                error={classifiedsError}
                errorSubject="os classificados"
                isRetrying={refetchingClassifieds}
                onRetry={() => void refetchClassifieds()}
                isEmpty={displayClassifieds.length === 0}
                emptyMessage="Nenhum classificado ativo encontrado nesta comunidade."
              >
                {displayClassifieds.map((item) => (
                  <ClassifiedPreviewRow key={item.id} item={item} />
                ))}
              </CommunityModulePreview>
            ) : (
              <CommunityModulePreview
                icon={UtensilsCrossed}
                title="Gastronomia da comunidade"
                description="Restaurantes, lanchonetes e sabores encontrados perto de você."
                countLabel={`${formatCount(displayGastronomy.length)} lugares em destaque`}
                actionHref={moduleUrls.gastronomy}
                actionLabel="Ver toda a gastronomia"
                loading={displayLoadingGastronomy}
                error={gastronomyError}
                errorSubject="a gastronomia"
                isRetrying={refetchingGastronomy}
                onRetry={() => void refetchGastronomy()}
                isEmpty={displayGastronomy.length === 0}
                emptyMessage="Nenhum estabelecimento gastronômico encontrado nesta comunidade."
              >
                {displayGastronomy.map((business) => (
                  <BusinessPreviewRow
                    key={business.id}
                    business={business}
                    href={buildBusinessHref(business, businessUrls.canonical)}
                  />
                ))}
              </CommunityModulePreview>
            )}
          </div>
        </div>

        {!isEmbeddedModule && selectedView === "feed" ? (
          <aside
            aria-label="Também no bairro"
            className={cn(
              "mt-6 min-w-0 space-y-5 xl:mt-0",
              // No celular, os eventos fecham o mural, não as outras abas.
              feedContextTab !== "feed" && "hidden xl:block",
            )}
          >
            {communityEventsPreviewEnabled && displayEvents.length > 0 ? (
              <SurfacePanel id="eventos">
                <SectionHeader
                  title="Próximos eventos"
                  actionHref={fullEventsEnabled ? moduleUrls.events : undefined}
                  actionLabel={fullEventsEnabled ? "Ver todos" : undefined}
                />
                {eventsError ? (
                  <CommunityOverviewErrorState
                    subject="os eventos"
                    hasItems
                    isRetrying={refetchingEvents}
                    onRetry={() => void refetchEvents()}
                  />
                ) : null}
                <div className="divide-y divide-territory-border">
                  {displayEvents.map((event) => (
                    <EventPreviewItem key={event.id} event={event} />
                  ))}
                </div>
              </SurfacePanel>
            ) : eventsError && communityEventsPreviewEnabled ? (
              <CommunityOverviewErrorState
                subject="os eventos"
                hasItems={false}
                isRetrying={refetchingEvents}
                onRetry={() => void refetchEvents()}
              />
            ) : null}

            {displayGroups.length > 0 ? (
              <SurfacePanel className="hidden xl:block">
                <SectionHeader title="Grupos" />
                <div className="divide-y divide-territory-border">
                  {displayGroups.map((group) => (
                    <GroupPreviewItem
                      key={group.id}
                      group={group}
                      href={communityUrls.groupDetail(group.id)}
                    />
                  ))}
                </div>
              </SurfacePanel>
            ) : null}

            {campaign ? (
              <SurfacePanel>
                <SectionHeader title="Anúncio local" />
                <SponsoredAdCard
                  campaign={campaign}
                  variant="compact"
                  className="border-territory-border bg-territory-raised text-territory-ink"
                />
              </SurfacePanel>
            ) : null}
          </aside>
        ) : null}
      </main>
    </div>
  );
}
