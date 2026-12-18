import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BadgeCheck,
  Bookmark,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Heart,
  Home,
  LayoutGrid,
  LogIn,
  MapPin,
  Megaphone,
  Newspaper,
  MessageCircle,
  Search,
  Share2,
  Store,
  Tag,
  UserPlus,
  UtensilsCrossed,
  Users,
  Wrench,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import {
  buildBusinessHref,
  buildCommunityViewHref,
  formatCount,
  formatPublicPostDate,
  formatSlugLabel,
  getCommunityDescription,
  getCommunityLocationLine,
  getCommunityTitle,
  getEventDateParts,
  getHeroImage,
  getPublicPostAuthor,
  getPublicPostTypeIcon,
  getPublicPostTypeLabel,
  getResolvedSlug,
  getTerritoryLocationLabel,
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
import {
  COMMUNITY_FEED_SORT_FILTERS,
  type CommunityFeedSortType,
} from "@/core/community-feed/utils/communityFeedTab";
import { filterPostsBySearchText } from "@/core/community-feed/utils/communityFeedSearch";
import { sanitizePostCount } from "@/shared/utils/postCounts";
import { COMMUNITY_FEED_COPY } from "@/core/community-feed/utils/communityCopy";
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
  isCommunitySocialView,
  type CommunityOverviewSection,
  type CommunityOverviewView,
} from "@/core/community-feed/navigation";
import { getPublicPostPreview } from "@/core/posts/utils/publicPostContent";
import { shareLink, sharePost } from "@/core/posts/utils/postShare";
import { eventRuntimeService, type PublicEvent } from "@/core/community-events";
import { Button } from "@/shared/components/ui/button";
import { SafeImage } from "@/shared/components/security/SafeImage";
import { cn } from "@/shared/utils/cn";
import { formatBrlNoCents } from "@/shared/utils/currency";
import { getRecordValue } from "@/shared/utils/recordLookup";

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

interface FocusShortcut {
  label: string;
  detail: string;
  icon: React.ElementType;
  href?: string;
  view?: CommunityOverviewView;
  isActive?: boolean;
  surface?: LaunchSurfaceKey;
}

const COMMUNITY_FEED_CONTEXT_SHORTCUTS = [
  { view: "feed", label: "Posts", icon: MessageCircle },
  { view: "groups", label: "Grupos", icon: Users },
  { view: "discussions", label: "Discussões", icon: MessageCircle },
] as const satisfies ReadonlyArray<{
  view: "feed" | "groups" | "discussions";
  label: string;
  icon: React.ElementType;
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
    <article className="rounded-xl border border-territory-border bg-territory-raised p-3">
      <div className="flex min-w-0 gap-3">
        <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-territory-border bg-territory-canvas text-center">
          <span className="text-lg font-bold leading-none text-territory-ink">
            {dateParts.day}
          </span>
          <span className="mt-1 text-[10px] font-semibold uppercase text-territory-muted">
            {dateParts.month}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-territory-ink">
            {event.title}
          </p>
          <p className="mt-1 truncate text-xs text-territory-brand">
            {normalizeCategoryLabel(event.category)}
          </p>
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-territory-muted">
            {dateParts.time}
            {event.location ? ` - ${event.location}` : ""}
          </p>
        </div>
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
      className="group flex min-w-0 items-center gap-3 rounded-xl px-1.5 py-1.5 transition-colors hover:bg-territory-raised"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-territory-brand/12 text-territory-brand">
        <Users className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-territory-ink">
          {group.name}
        </span>
        <span className="block truncate text-xs text-territory-muted">
          {normalizeCategoryLabel(group.category)} - {formatCount(membersCount)}{" "}
          membros
        </span>
      </span>
      <span className="shrink-0 rounded-lg border border-territory-brand/25 px-2 py-1 text-xs font-semibold text-territory-brand">
        Abrir
      </span>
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

function DiscussionPreviewItem({
  post,
  onSelectPost,
}: {
  post: DiscussionPreviewPost;
  onSelectPost: (postId: string) => void;
}) {
  const Icon = getPublicPostTypeIcon(post.type);

  // O artigo alvo (`#post-<id>`) só existe na aba Feed; nas abas/vistas de
  // discussões uma âncora pura era link morto. O clique troca para o Feed e
  // só então rola até a publicação (ver handleSelectDiscussionPost).
  return (
    <button
      type="button"
      onClick={() => onSelectPost(post.id)}
      className="group block w-full rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-territory-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/40"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-territory-brand/10 text-territory-sun">
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block line-clamp-2 text-sm font-semibold leading-5 text-territory-ink">
            {getPublicPostPreview(post.content, 76)}
          </span>
          <span className="mt-0.5 flex items-center gap-2 text-xs text-territory-muted">
            <span>{sanitizePostCount(post.comments_count)} respostas</span>
            <span aria-hidden="true">-</span>
            <span>{formatPublicPostDate(post.created_at)}</span>
          </span>
        </span>
      </div>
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
        "rounded-territory-highlight border border-territory-border bg-territory-surface p-4 text-territory-ink shadow-territory-highlight",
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
      <h2 className="text-sm font-semibold text-territory-ink">{title}</h2>
      {actionHref && actionLabel ? (
        <Link
          to={actionHref}
          className="shrink-0 text-xs font-semibold text-territory-brand transition-colors hover:text-territory-brand-strong"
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
}: {
  activeContextTab: CommunityFeedContextTab;
  onContextTabChange: (tab: CommunityFeedContextTab) => void;
}) {
  return (
    <div
      className="flex min-w-0 gap-6 overflow-x-auto rounded-xl border border-territory-border bg-territory-surface px-3 shadow-territory-highlight [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="group"
      aria-label="Navegação contextual do feed"
    >
      {COMMUNITY_FEED_CONTEXT_SHORTCUTS.map(({ view, label, icon: Icon }) => (
        <button
          key={view}
          type="button"
          data-community-feed-shortcut={view}
          onClick={() => onContextTabChange(view)}
          aria-pressed={activeContextTab === view}
          className={cn(
            "relative inline-flex min-h-10 shrink-0 items-center gap-1.5 border-0 px-0 text-xs font-medium transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-transparent hover:text-territory-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/70",
            activeContextTab === view
              ? "font-semibold text-territory-brand after:bg-territory-brand"
              : "text-territory-muted",
          )}
          aria-controls="community-feed-context-panel"
        >
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}

function CommunityPostSortControls({
  value,
  onChange,
}: {
  value: CommunityFeedSortType;
  onChange: (sort: CommunityFeedSortType) => void;
}) {
  return (
    <div
      className="flex min-w-0 items-center gap-2 overflow-x-auto px-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="group"
      aria-label="Ordenação dos posts"
      data-community-post-sort="true"
    >
      <span className="shrink-0 text-xs font-medium text-territory-muted">
        Ordenar:
      </span>
      {COMMUNITY_FEED_SORT_FILTERS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "inline-flex min-h-8 shrink-0 items-center rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-brand/70",
            value === id
              ? "border-territory-brand/35 bg-territory-brand/12 text-territory-brand"
              : "border-territory-border bg-territory-raised text-territory-muted hover:border-territory-brand/25 hover:text-territory-ink",
          )}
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
      className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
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
        className="shrink-0 rounded-full border border-destructive/40 px-3 py-1 text-xs font-semibold transition-colors hover:bg-destructive/15 disabled:cursor-not-allowed disabled:opacity-60"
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
              subject="as discussões"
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
  const content = (
    <>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-territory-border bg-category-business/12 text-category-business">
        {business.logo_url ? (
          <SafeImage
            src={business.logo_url}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <Store className="h-5 w-5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[0.68rem] font-semibold uppercase text-category-business">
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
  return (
    <article className="flex min-h-[4.75rem] min-w-0 items-center gap-3 rounded-xl border border-territory-border bg-territory-raised px-3 py-2">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-territory-border bg-category-discussion/12 text-category-discussion">
        {service.logo_url ? (
          <SafeImage
            src={service.logo_url}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <Wrench className="h-5 w-5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[0.68rem] font-semibold uppercase text-category-discussion">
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
        <span className="text-[0.68rem] font-semibold uppercase text-category-classified">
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
      <Icon className="h-4 w-4 shrink-0" />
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
      <span className={className} data-community-nav-item={item.key} aria-disabled="true">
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
  const heroImage = getHeroImage(resolved);
  const communityTitle = getCommunityTitle(territoryName, communityProfile);
  const locationLabel = getTerritoryLocationLabel(resolved);
  const communityLocationLine = getCommunityLocationLine(resolved);
  const description = getCommunityDescription(territoryName, communityProfile);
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
  const [mobileSectionsExpanded, setMobileSectionsExpanded] = useState(false);
  const [internalView, setInternalView] =
    useState<CommunityOverviewView>("feed");
  const mobileSectionsId = React.useId();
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
      setMobileSectionsExpanded(false);
    },
    [activeView, onViewChange],
  );
  const handleModuleNavigate = useCallback(() => {
    setMobileSectionsExpanded(false);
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
    enabled:
      filterReady &&
      !isEmbeddedModule &&
      selectedView === "business",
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
    enabled:
      filterReady &&
      !isEmbeddedModule &&
      selectedView === "classifieds",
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
      (selectedView === "groups" ||
        (selectedView === "feed" && feedContextTab === "groups")),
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
            sanitizePostCount(left.comments_count) ||
          newestFirst(left, right),
      );
    }

    return posts.sort(
      (left, right) =>
        getPostEngagement(right) - getPostEngagement(left) ||
        newestFirst(left, right),
    );
  }, [displayPosts, postSort]);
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
      const target = document.getElementById(
        `post-${pendingDiscussionPostId}`,
      );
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

  const { campaign, isLoading: loadingAd } = useAdDelivery("sidebar_widget", {
    fallbackLocationId,
    enabled:
      filterReady &&
      !isEmbeddedModule &&
      selectedView === "feed",
  });

  const moduleLinks = useMemo<ModuleLink[]>(() => {
    const links: ModuleLink[] = [
      {
        key: "feed",
        label: "Feed",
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

  const statItems = [
    {
      label: "Empresas locais",
      value: stats?.businesses ?? null,
      icon: Building2,
    },
    {
      label: "Classificados ativos",
      value: stats?.classifieds ?? null,
      icon: Tag,
    },
    {
      label: "Publicações recentes",
      value:
        displayFeedError && displayPostCount === 0 ? null : displayPostCount,
      icon: MessageCircle,
    },
    {
      label: "Eventos disponíveis",
      value: !communityEventsPreviewEnabled
        ? 0
        : eventsError && !eventsPreviewPage
          ? null
          : displayEventsTotal,
      icon: CalendarDays,
    },
  ];

  const focusShortcutCandidates: FocusShortcut[] = [
    {
      label: "Feed",
      detail: `${formatCount(displayPostCount)} publicações`,
      href: isEmbeddedModule
        ? buildCommunityViewHref(communityUrls.feed, "feed")
        : undefined,
      view: isEmbeddedModule ? undefined : ("feed" as const),
      icon: MessageCircle,
      isActive: !activeSection && selectedView === "feed",
    },
    {
      label: "Empresas",
      detail: statsCountLabel(stats?.businesses, "locais") ?? `${formatCount(displayBusinesses.length)} locais`,
      href: isEmbeddedModule ? moduleUrls.business : undefined,
      view: isEmbeddedModule ? undefined : ("business" as const),
      icon: Building2,
      surface: "business",
      isActive:
        activeSection === "business" ||
        (!activeSection && selectedView === "business"),
    },
    {
      label: "Serviços",
      detail: statsCountLabel(stats?.services, "prestadores") ?? `${formatCount(displayServices.length)} prestadores`,
      href: isEmbeddedModule ? moduleUrls.services : undefined,
      view: isEmbeddedModule ? undefined : ("services" as const),
      icon: Wrench,
      surface: "services",
      isActive:
        activeSection === "services" ||
        (!activeSection && selectedView === "services"),
    },
    {
      label: "Classificados",
      detail: statsCountLabel(stats?.classifieds, "ativos") ?? `${formatCount(displayClassifieds.length)} ativos`,
      href: isEmbeddedModule ? moduleUrls.classifieds : undefined,
      view: isEmbeddedModule ? undefined : ("classifieds" as const),
      icon: Tag,
      surface: "classifieds",
      isActive:
        activeSection === "classifieds" ||
        (!activeSection && selectedView === "classifieds"),
    },
    {
      label: "Gastronomia",
      detail: `${formatCount(displayGastronomy.length)} lugares em destaque`,
      href: isEmbeddedModule ? moduleUrls.gastronomy : undefined,
      view: isEmbeddedModule ? undefined : ("gastronomy" as const),
      icon: UtensilsCrossed,
      surface: "gastronomy",
      isActive:
        activeSection === "gastronomy" ||
        (!activeSection && selectedView === "gastronomy"),
    },
  ];
  const focusShortcutLinks = focusShortcutCandidates.filter(
    (item) => !item.surface || isLaunchSurfaceEnabled(item.surface),
  );
  const primaryModuleLinks = moduleLinks.slice(0, 3);
  const secondaryModuleLinks = moduleLinks.slice(3);
  const hasSecondaryModuleLinks = secondaryModuleLinks.length > 0;

  return (
    <div
      className="mx-auto w-full max-w-[76rem] min-w-0 px-4 py-5 text-territory-ink sm:px-6 sm:py-7 lg:px-8"
      data-community-overview="community-first"
      data-community-state="active"
    >
      <main className="min-w-0 space-y-4 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-x-5 xl:gap-y-4 xl:space-y-0">
        <section
          data-community-hero="true"
          className="relative isolate overflow-hidden rounded-territory-highlight border border-territory-border bg-territory-image-overlay shadow-territory-highlight xl:col-span-2 xl:col-start-1 xl:row-start-1"
        >
          {/* Decorative photo on its own layer: the same image is the
              alt="" thumbnail and the community name is the <h1>, so
              nothing is conveyed by the background alone. Keeping it off
              the <section> also means forced-colors can strip it without
              touching the content. The solid overlay token on the section
              stays as the readable fallback if the photo fails to load. */}
          <div
            aria-hidden="true"
            className="absolute -inset-px"
            style={{
              backgroundImage: `linear-gradient(90deg, hsl(var(--territory-image-overlay) / 0.84) 0%, hsl(var(--territory-image-overlay) / 0.64) 43%, hsl(var(--territory-image-overlay) / 0.16) 100%), url(${heroImage})`,
              backgroundPosition: "center 48%",
              backgroundSize: "cover",
            }}
          />
          <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,hsl(var(--territory-brand)/0.12),transparent_32%)]" />
          <div className="relative px-4 py-5 sm:min-h-[14rem] sm:px-6 sm:py-6 lg:px-8 xl:min-h-[13rem]">
            <div className="flex min-w-0 flex-col justify-between gap-5 xl:grid xl:h-full xl:grid-cols-[minmax(0,1fr)_21rem] xl:items-center xl:gap-7">
              <div className="flex min-w-0 flex-row items-center gap-3 sm:gap-4 xl:gap-4">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-territory-on-image/20 bg-territory-on-image/10 shadow-xl shadow-territory-image-overlay/25 sm:h-20 sm:w-20 md:h-24 md:w-24 md:rounded-2xl xl:h-24 xl:w-24">
                  <SafeImage
                    src={heroImage}
                    alt=""
                    className="h-full w-full object-cover"
                    loading="eager"
                  />
                </div>
                <div className="min-w-0 xl:max-w-[36rem]">
                  <h1 className="text-xl font-semibold leading-tight text-territory-on-image sm:text-3xl md:text-4xl xl:text-[1.75rem]">
                    {communityTitle}
                  </h1>
                  <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs font-normal text-territory-on-image/80 sm:mt-1 sm:gap-2 sm:text-sm xl:text-xs">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-territory-brand-strong sm:h-4 sm:w-4" />
                    <span className="truncate">
                      {communityLocationLine}
                      {locationLabel !== communityLocationLine
                        ? ` - ${locationLabel}`
                        : ""}
                    </span>
                  </p>
                  <p className="mt-1 line-clamp-2 max-w-xl overflow-hidden text-xs font-normal leading-4 text-territory-on-image/70 sm:mt-2 sm:text-base sm:leading-6 xl:text-xs xl:leading-[1.15rem]">
                    {description}
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 xl:grid xl:grid-cols-[minmax(0,7.25rem)_12rem] xl:items-center xl:gap-3">
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2 xl:grid-cols-1 xl:gap-2">
                  {statItems.map((item, index) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className={cn(
                          "min-w-0 rounded-lg border border-territory-on-image/10 bg-territory-image-overlay/25 px-1.5 py-1 backdrop-blur sm:rounded-xl sm:px-2.5 md:rounded-2xl md:px-4 md:py-2 xl:rounded-none xl:border-0 xl:bg-transparent xl:px-0 xl:py-0 xl:backdrop-blur-0",
                          index >= 2 ? "xl:hidden" : "",
                        )}
                      >
                        <div className="flex items-center gap-1 text-territory-on-image sm:gap-2">
                          <Icon className="h-3.5 w-3.5 shrink-0 text-territory-brand-strong sm:h-4 sm:w-4 xl:text-territory-on-image/80" />
                          <strong className="truncate text-xs sm:text-sm md:text-base xl:text-xl">
                            {item.value === null ? "—" : formatCount(item.value)}
                          </strong>
                        </div>
                        <p className="mt-0.5 truncate text-[0.55rem] leading-tight text-territory-on-image/60 sm:text-[0.66rem] md:text-xs xl:mt-1">
                          {item.label}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:flex sm:shrink-0 sm:flex-nowrap sm:gap-3 sm:overflow-x-auto sm:pb-1 sm:[-ms-overflow-style:none] sm:[scrollbar-width:none] md:flex-wrap md:justify-end md:overflow-visible md:pb-0 xl:flex-col xl:gap-2 xl:pb-0 sm:[&::-webkit-scrollbar]:hidden">
                  {mode === "member" && canCreatePost ? (
                    <Button
                      type="button"
                      onClick={() => onOpenCreatePost?.()}
                      className="min-h-8 w-full rounded-lg bg-territory-brand px-2 text-xs font-semibold text-territory-image-overlay hover:bg-territory-brand-strong sm:min-h-9 sm:w-auto sm:shrink-0 sm:rounded-xl sm:px-3 sm:text-sm md:min-h-11 md:px-5 xl:w-48 xl:text-xs"
                    >
                      <MessageCircle className="mr-2 h-4 w-4" />
                      Criar publicação
                    </Button>
                  ) : mode === "public" ? (
                    <Link
                      to={loginHref}
                      className="inline-flex min-h-8 w-full items-center justify-center rounded-lg bg-territory-brand px-2 text-xs font-semibold text-territory-image-overlay transition-colors hover:bg-territory-brand-strong sm:min-h-9 sm:w-auto sm:shrink-0 sm:rounded-xl sm:px-3 sm:text-sm md:min-h-11 md:px-5 xl:w-48 xl:text-xs"
                    >
                      <LogIn className="mr-2 h-4 w-4 xl:hidden" />
                      <span className="xl:hidden">Participar</span>
                      <span className="hidden xl:inline">
                        Participar da comunidade
                      </span>
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleShareCommunity}
                    className="inline-flex min-h-9 w-full items-center justify-center rounded-xl border border-territory-on-image/20 bg-territory-image-overlay/15 px-3 text-xs font-semibold text-territory-on-image transition-colors hover:bg-territory-on-image/10 sm:w-auto xl:w-48"
                  >
                    <UserPlus className="mr-2 h-4 w-4" />
                    Convidar amigos
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="relative hidden border-t border-territory-on-image/10 px-4 py-2 xl:flex xl:min-h-12 xl:items-center xl:gap-5">
            {focusShortcutLinks.map((item) => {
              const Icon = item.icon;
              const view = item.view;
              const className = cn(
                "inline-flex min-h-9 items-center gap-2 rounded-xl px-3 text-sm font-medium transition-colors",
                item.isActive
                  ? "bg-territory-brand/15 text-territory-on-image"
                  : "text-territory-on-image/70 hover:bg-territory-on-image/[0.06] hover:text-territory-on-image",
              );
              const content = (
                <>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </>
              );

              return view ? (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleViewChange(view)}
                  className={className}
                  aria-pressed={item.isActive}
                  aria-controls="community-primary-content"
                >
                  {content}
                </button>
              ) : item.href?.startsWith("#") ? (
                <a key={item.label} href={item.href} className={className}>
                  {content}
                </a>
              ) : item.href ? (
                <Link key={item.label} to={item.href} className={className}>
                  {content}
                </Link>
              ) : (
                <span key={item.label} className={className} aria-disabled="true">
                  {content}
                </span>
              );
            })}
          </div>
        </section>

        <div className="sm:hidden" data-community-mobile-primary-nav="true">
          <div
            className={cn(
              "grid gap-1.5",
              hasSecondaryModuleLinks ? "grid-cols-4" : "grid-cols-3",
            )}
          >
            {primaryModuleLinks.map((item) => (
              <ModuleNavLink
                key={item.key}
                item={item}
                onViewChange={handleViewChange}
                labelClassName="max-w-none whitespace-nowrap"
                className={cn(
                  "inline-flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border px-1 text-[0.625rem] font-semibold leading-none transition-colors min-[360px]:text-[0.6875rem] min-[480px]:min-h-11 min-[480px]:flex-row min-[480px]:gap-1.5 min-[480px]:px-2",
                  item.isActive
                    ? "border-territory-brand/40 bg-territory-brand/15 text-territory-brand-strong"
                    : "border-territory-border bg-territory-surface text-territory-muted hover:text-territory-ink",
                )}
              />
            ))}
            {hasSecondaryModuleLinks ? (
              <button
                type="button"
                data-community-sections-trigger="true"
                onClick={() => setMobileSectionsExpanded((current) => !current)}
              className={cn(
                "inline-flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border border-territory-border bg-territory-surface px-1 text-[0.625rem] font-semibold leading-none text-territory-muted transition-colors hover:text-territory-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-territory-focus min-[360px]:text-[0.6875rem] min-[480px]:min-h-11 min-[480px]:flex-row min-[480px]:gap-1.5 min-[480px]:px-2",
                (mobileSectionsExpanded || isEmbeddedModule) &&
                  "border-territory-brand/35 bg-territory-brand/10 text-territory-brand-strong",
              )}
              aria-expanded={mobileSectionsExpanded}
              aria-controls={mobileSectionsId}
            >
                <LayoutGrid
                  className="h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>Seções</span>
              </button>
            ) : null}
          </div>
          {hasSecondaryModuleLinks && mobileSectionsExpanded ? (
            <nav
              id={mobileSectionsId}
              data-community-sections-menu="true"
              className="mt-2 grid grid-cols-2 gap-1.5 rounded-2xl border border-territory-border bg-territory-raised p-2 shadow-territory-highlight"
              aria-label="Outras seções da comunidade"
            >
              {secondaryModuleLinks.map((item) => (
                <ModuleNavLink
                  key={item.key}
                  item={item}
                  onViewChange={handleViewChange}
                  onNavigate={handleModuleNavigate}
                  className={cn(
                    "flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-territory-brand/10 hover:text-territory-ink",
                    item.isActive
                      ? "bg-territory-brand/12 text-territory-brand-strong"
                      : "text-territory-muted",
                  )}
                />
              ))}
            </nav>
          ) : null}
        </div>

        <div className="hidden gap-2 overflow-x-auto pb-1 sm:flex xl:hidden [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {moduleLinks.map((item) => (
            <ModuleNavLink
              key={item.key}
              item={item}
              onViewChange={handleViewChange}
              className={cn(
                "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors",
                item.isActive
                  ? "border-territory-brand/40 bg-territory-brand/15 text-territory-brand-strong"
                  : "border-territory-border bg-territory-surface text-territory-muted hover:text-territory-ink",
              )}
            />
          ))}
        </div>

        <div className="hidden gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 xl:hidden [&::-webkit-scrollbar]:hidden">
          {focusShortcutLinks.map((item) => {
            const Icon = item.icon;
            const view = item.view;
            const className = cn(
              "group flex min-h-14 min-w-[13.5rem] items-center gap-3 rounded-2xl border px-3 py-2.5 text-territory-ink shadow-territory-highlight backdrop-blur transition-colors hover:border-territory-brand/30 hover:bg-territory-brand/[0.06] sm:min-w-0",
              item.isActive
                ? "border-territory-brand/35 bg-territory-brand/12"
                : "border-territory-border bg-territory-raised",
            );
            const content = (
              <>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-territory-brand/12 text-territory-brand-strong transition-colors group-hover:bg-territory-brand/20">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {item.label}
                  </span>
                  <span className="block truncate text-xs text-territory-muted">
                    {item.detail}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-territory-muted" />
              </>
            );

            return view ? (
              <button
                key={item.label}
                type="button"
                onClick={() => handleViewChange(view)}
                className={className}
                aria-pressed={item.isActive}
                aria-controls="community-primary-content"
              >
                {content}
              </button>
            ) : item.href?.startsWith("#") ? (
              <a key={item.label} href={item.href} className={className}>
                {content}
              </a>
            ) : item.href ? (
              <Link key={item.label} to={item.href} className={className}>
                {content}
              </Link>
            ) : (
              <span key={item.label} className={className} aria-disabled="true">
                {content}
              </span>
            );
          })}
        </div>

        <div
          id="community-primary-content"
          className={cn(
            "grid min-w-0 gap-4 xl:col-start-1 xl:row-start-2",
            (isEmbeddedModule || selectedView !== "feed") && "xl:col-span-2",
          )}
          aria-live="polite"
          data-community-module-content={
            isEmbeddedModule ? activeSection : undefined
          }
        >
          <div className="order-1 min-w-0 space-y-4 xl:space-y-2">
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
                      className="xl:p-3"
                    />
                  ) : null}

                  <CommunityFeedContextNavigation
                    activeContextTab={feedContextTab}
                    onContextTabChange={handleFeedContextTabChange}
                  />

                  <div
                    id="community-feed-context-panel"
                    className="space-y-3"
                    data-community-feed-context-panel={feedContextTab}
                  >
                    {feedContextTab === "feed" ? (
                      <>
                        <SurfacePanel className="p-2.5">
                          <div className="mb-3 flex min-w-0 items-center gap-2">
                            <div className="relative min-w-0 flex-1">
                              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-territory-muted" />
                              <input
                                type="search"
                                value={feedSearchText}
                                onChange={(event) =>
                                  handleFeedSearchTextChange(event.target.value)
                                }
                                placeholder={
                                  COMMUNITY_FEED_COPY.searchPlaceholder
                                }
                                aria-label={COMMUNITY_FEED_COPY.searchAriaLabel}
                                className="min-h-11 w-full min-w-0 rounded-full border border-territory-border bg-territory-raised py-2 pl-9 pr-3 text-sm text-territory-ink outline-none transition-colors placeholder:text-territory-muted focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary/40"
                              />
                            </div>
                            {isFeedSearching ? (
                              <button
                                type="button"
                                onClick={() => handleFeedSearchTextChange("")}
                                aria-label={
                                  COMMUNITY_FEED_COPY.clearSearchAriaLabel
                                }
                                className="flex min-h-11 shrink-0 items-center rounded-full border border-territory-border bg-territory-raised px-3 text-xs font-semibold text-territory-muted transition-colors hover:text-territory-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                              >
                                {COMMUNITY_FEED_COPY.clearSearchLabel}
                              </button>
                            ) : null}
                          </div>
                          <p role="status" aria-live="polite" className="sr-only">
                            {isFeedSearching
                              ? `${displayPosts.length} publicações encontradas para "${feedSearchText.trim()}"`
                              : ""}
                          </p>
                          <CommunityPostSortControls
                            value={postSort}
                            onChange={setPostSort}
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
                            <div className="mt-3 space-y-2">
                              {[0, 1, 2].map((index) => (
                                <div
                                  key={index}
                                  className="h-32 animate-pulse rounded-2xl border border-territory-border bg-territory-raised"
                                />
                              ))}
                            </div>
                          ) : displayPosts.length === 0 && !displayFeedError ? (
                            <p className="rounded-xl border border-dashed border-territory-border bg-territory-raised px-3 py-8 text-center text-sm text-territory-muted">
                              {isFeedSearching
                                ? `Nenhuma publicação encontrada para "${feedSearchText.trim()}" nas publicações já carregadas deste território.`
                                : "Nenhuma publicação pública encontrada neste território."}
                            </p>
                          ) : (
                            <div className="space-y-3">
                              {sortedDisplayPosts.map((post) => {
                                const Icon = getPublicPostTypeIcon(post.type);
                                const avatarUrl = getPublicPostAvatar(post);
                                const summary = getPublicPostSummary(post);
                                const postImages = getPublicPostImages(post);
                                return (
                                  <article
                                    id={`post-${post.id}`}
                                    tabIndex={-1}
                                    key={post.id}
                                    data-feed-post-id={post.id}
                                    className="rounded-xl border border-territory-border bg-territory-raised px-3 py-2.5 shadow-territory-highlight [content-visibility:auto] [contain-intrinsic-size:0_520px]"
                                  >
                                    <div className="flex min-w-0 items-start gap-3">
                                      <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-territory-border bg-territory-brand/12 text-territory-brand-strong">
                                        {resolveAvatarSource(avatarUrl) ? (
                                          <SafeImage
                                            src={resolveAvatarSource(avatarUrl) ?? ""}
                                            alt=""
                                            className="h-full w-full object-cover"
                                            loading="lazy"
                                          />
                                        ) : (
                                          <Icon className="h-4 w-4" />
                                        )}
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        <p className="truncate text-xs font-semibold text-territory-ink">
                                          {getPublicPostAuthor(post)}
                                          <span className="mx-1.5 font-normal text-territory-muted/60">
                                            •
                                          </span>
                                          <span className="font-normal text-territory-muted">
                                            {getPublicPostRole(post)}
                                          </span>
                                        </p>
                                        <p className="mt-0.5 text-[0.68rem] text-territory-muted">
                                          {formatPublicPostDate(
                                            post.created_at,
                                          )}{" "}
                                          atrás
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={onRequireLogin}
                                        className="px-1 text-lg leading-none text-territory-muted hover:text-territory-ink"
                                        aria-label="Mais opções"
                                      >
                                        •••
                                      </button>
                                    </div>
                                    <div className="mt-1.5">
                                      <span className="inline-flex min-h-4 items-center rounded px-1.5 text-[0.61rem] font-medium text-territory-brand-strong ring-1 ring-inset ring-territory-brand/20">
                                        {getPublicPostTypeLabel(post.type)}
                                      </span>
                                      <h3 className="mt-1 text-[0.92rem] font-semibold leading-[1.15rem] text-territory-ink">
                                        {getPublicPostTitle(post)}
                                      </h3>
                                      {summary ? (
                                        <p className="mt-0.5 text-[0.7rem] leading-4 text-territory-muted">
                                          {summary}
                                        </p>
                                      ) : null}
                                      {postImages.length > 0 ? (
                                        <ImageGallery
                                          images={postImages}
                                          className="mt-2"
                                        />
                                      ) : null}
                                    </div>
                                    <div className="mt-1.5 flex items-center gap-6 border-t border-territory-border pt-1.5 text-[0.7rem] text-territory-muted">
                                      <button
                                        type="button"
                                        onClick={onRequireLogin}
                                        className="inline-flex items-center gap-1.5 hover:text-territory-ink"
                                      >
                                        <MessageCircle className="h-3.5 w-3.5" />
                                        {sanitizePostCount(post.comments_count)}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={onRequireLogin}
                                        className="inline-flex items-center gap-1.5 hover:text-territory-ink"
                                      >
                                        <Heart className="h-3.5 w-3.5" />
                                        {sanitizePostCount(post.likes_count)}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSharePost(post.id)}
                                        className="inline-flex items-center gap-1.5 hover:text-territory-ink"
                                      >
                                        <Share2 className="h-3.5 w-3.5" />
                                        Compartilhar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={onRequireLogin}
                                        className="ml-auto inline-flex items-center hover:text-territory-ink"
                                        aria-label="Salvar publicação"
                                      >
                                        <Bookmark className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </article>
                                );
                              })}
                            </div>
                          )}

                          {displayHasNextPage ? (
                            <div className="mt-4 flex justify-center">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={loadMore}
                                disabled={displayIsFetchingNextPage}
                                className="rounded-xl border-territory-border bg-territory-raised text-territory-ink hover:bg-territory-brand/10"
                              >
                                {displayIsFetchingNextPage
                                  ? "Carregando..."
                                  : "Carregar mais"}
                              </Button>
                            </div>
                          ) : null}
                        </SurfacePanel>
                      </>
                    ) : feedContextTab === "groups" ? (
                      <CommunityGroupsPreview
                        id="feed-groups-tab"
                        className="p-3 sm:p-4"
                        groups={displayGroups}
                        loading={displayLoadingGroups}
                        error={displayGroupsError}
                        isRetrying={displayRetryingGroups}
                        onRetry={displayRetryGroups}
                        actionHref={communityUrls.groups}
                        groupHref={(group) => communityUrls.groupDetail(group.id)}
                      />
                    ) : (
                      <CommunityDiscussionsPreview
                        id="feed-discussions-tab"
                        className="p-3 sm:p-4"
                        title="Discussões da comunidade"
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
                <SurfacePanel id="groups-view" className="p-3 sm:p-4">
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
                  <SurfacePanel id="discussions-view" className="p-3 sm:p-4">
                    <div className="mb-4">
                      <h2 className="text-base font-semibold text-territory-ink">
                        Discussões da comunidade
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
                            subject="as discussões"
                            hasItems={trendingDiscussions.length > 0}
                            isRetrying={refetchingFeed}
                            onRetry={displayRetryFeed}
                          />
                        ) : null}
                        {trendingDiscussions.length > 0 ? (
                          <div className="space-y-3">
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
                            title="Nenhuma discussão publicada"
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
          <div className="min-w-0 space-y-4 xl:col-start-2 xl:row-start-2 xl:space-y-3">
            <SurfacePanel id="eventos" className="p-3">
              <SectionHeader
                title="Próximos eventos"
                actionHref={fullEventsEnabled ? moduleUrls.events : undefined}
                actionLabel={fullEventsEnabled ? "Ver todos" : undefined}
              />
              {!communityEventsPreviewEnabled ? (
                <EmptyCommunityState
                  icon={CalendarDays}
                  title="Módulo de eventos aguardando ativação"
                  description="A agenda já está prevista na página, mas a prévia comunitária de eventos segue desligada no launch scope."
                />
              ) : displayLoadingEvents ? (
                <div className="space-y-2">
                  {[0, 1].map((index) => (
                    <div
                      key={index}
                      className="h-20 animate-pulse rounded-xl border border-territory-border bg-territory-raised"
                    />
                  ))}
                </div>
              ) : (
                <>
                  {eventsError ? (
                    <CommunityOverviewErrorState
                      subject="os eventos"
                      hasItems={displayEvents.length > 0}
                      isRetrying={refetchingEvents}
                      onRetry={() => void refetchEvents()}
                    />
                  ) : null}
                  {displayEvents.length > 0 ? (
                    <div className="space-y-2">
                      {displayEvents.map((event) => (
                        <EventPreviewItem key={event.id} event={event} />
                      ))}
                    </div>
                  ) : eventsError ? null : (
                    <EmptyCommunityState
                      icon={CalendarDays}
                      title="Nenhum evento público nesta comunidade"
                      description="Quando eventos aprovados existirem para este território, eles aparecem aqui em modo de leitura."
                      ctaHref={fullEventsEnabled ? moduleUrls.events : undefined}
                      ctaLabel={fullEventsEnabled ? "Abrir eventos" : undefined}
                    />
                  )}
                </>
              )}
            </SurfacePanel>

            <SurfacePanel className="xl:hidden">
              <SectionHeader title="Anúncio local" />
              {loadingAd ? (
                <div className="h-24 animate-pulse rounded-xl border border-territory-border bg-territory-raised" />
              ) : campaign ? (
                <SponsoredAdCard
                  campaign={campaign}
                  variant="compact"
                  className="border-territory-brand/20 bg-territory-brand/10 text-territory-ink"
                />
              ) : (
                <p className="rounded-xl border border-dashed border-territory-border bg-territory-raised px-3 py-4 text-sm text-territory-muted">
                  Nenhuma campanha patrocinada ativa para este território.
                </p>
              )}
            </SurfacePanel>
          </div>
        ) : null}
      </main>
    </div>
  );
}
