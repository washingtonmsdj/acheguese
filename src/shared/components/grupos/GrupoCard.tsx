import { memo, forwardRef, useMemo, useCallback } from "react";
import { ChevronRight, Lock, Sparkles, TrendingUp, Users } from "lucide-react";
import { motion } from "framer-motion";
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/cn";
import {
  getGroupCategory,
  getGroupSubject,
} from "@/shared/constants/groupTaxonomy";
import { sanitizePostCount } from "@/shared/utils/postCounts";
import { resolveAvatarSource } from "@/shared/media/avatarSource";
import { resolveGroupJoinAction } from "@/shared/utils/groupJoinPolicy";
import { resolveGroupMemberVisibility } from "@/shared/utils/groupMemberVisibility";

interface Group {
  id: string;
  name: string;
  category: string | null;
  created_at: string;
  members_count: number;
  avatar_url?: string | null;
  description?: string | null;
  is_private: boolean;
  is_member: boolean;
  join_policy?: string | null;
  posting_policy?: string | null;
  member_visibility?: string | null;
  media_policy?: string | null;
  capabilities?: Record<string, boolean> | null;
}

interface GrupoCardProps {
  group: Group;
  variant?: "row" | "list" | "compact";
  index?: number;
  onClick: () => void;
  onJoin?: (e: React.MouseEvent, groupId: string) => void;
  /** Entrada deste grupo em voo (single-flight do dono da lista). */
  joinPending?: boolean;
  className?: string;
}

const CARD_ANIMATION = {
  initial: { opacity: 0, y: 12, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, scale: 0.95 },
  transition: { duration: MOTION_DURATION_S.slow },
};

const HOVER_SCALE = 1;
const TAP_SCALE = 0.98;

function getCategoryInfo(categoryId: string | null) {
  const category = getGroupCategory(categoryId);
  return {
    token: category.token,
    label: category.label,
    color: category.tone || "text-muted-foreground",
  };
}

function isNewGroup(date: string): boolean {
  try {
    const now = new Date();
    const groupDate = new Date(date);
    const diffInDays =
      (now.getTime() - groupDate.getTime()) / (1000 * 60 * 60 * 24);
    return diffInDays < 7;
  } catch {
    return false;
  }
}

function isPopularGroup(membersCount: number): boolean {
  return membersCount >= 50;
}

export const GrupoCard = memo(
  forwardRef<HTMLDivElement, GrupoCardProps>(function GrupoCard(
    { group, variant = "list", index = 0, onClick, onJoin, joinPending = false, className },
    ref,
  ) {
    const categoryInfo = useMemo(
      () => getCategoryInfo(group.category),
      [group.category],
    );
    const isNew = useMemo(
      () => isNewGroup(group.created_at),
      [group.created_at],
    );
    const membersCount = sanitizePostCount(group.members_count);
    const isPopularRaw = useMemo(() => isPopularGroup(membersCount), [membersCount]);

    const isPrivate =
      group.is_private ||
      (group as { visibility?: string }).visibility === "private";
    const isMember = group.is_member;
    const joinAction = resolveGroupJoinAction(group.join_policy);
    const joinLabel = joinPending ? "Entrando…" : "Entrar";
    const { canViewCount } = resolveGroupMemberVisibility(
      group.member_visibility,
      isMember,
    );
    const isPopular = canViewCount && isPopularRaw;

    const handleClick = useCallback(() => {
      onClick();
    }, [onClick]);

    const handleJoinClick = useCallback(
      (e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
        if (joinPending) return;
        onJoin?.(e, group.id);
      },
      [onJoin, group.id, joinPending],
    );

    if (variant === "compact") {
      return (
        <motion.article
          ref={ref}
          {...CARD_ANIMATION}
          transition={{
            ...CARD_ANIMATION.transition,
            delay: Math.min(index, 5) * 0.05,
          }}
          whileHover={{ scale: HOVER_SCALE }}
          whileTap={{ scale: TAP_SCALE }}
          onClick={handleClick}
          className={cn(
            "group relative flex cursor-pointer flex-col overflow-hidden rounded-lg border border-border/50 bg-card transition-all duration-200 hover:border-primary/30 hover:shadow-md",
            className,
          )}
          role="article"
          aria-label={`Grupo: ${group.name}`}
        >
          <div className="relative flex aspect-square items-center justify-center overflow-hidden bg-gradient-to-br from-primary/10 to-purple-500/10 p-4">
            {resolveAvatarSource(group.avatar_url) ? (
              <img
                src={resolveAvatarSource(group.avatar_url) ?? undefined}
                alt={group.name}
                className="h-full w-full rounded-xl object-cover"
                loading="lazy"
              />
            ) : (
              <span className="text-xl font-bold">{categoryInfo.token}</span>
            )}
            {isPrivate && (
              <div className="absolute left-2 top-2">
                <Badge className="h-5 border-0 bg-amber-500/90 text-[10px] font-bold text-white backdrop-blur-sm">
                  <Lock className="h-2.5 w-2.5" />
                </Badge>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 p-3">
            <h3 className="line-clamp-2 text-sm font-bold leading-tight text-foreground transition-colors group-hover:text-primary">
              {group.name}
            </h3>
            {canViewCount ? (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Users className="h-3 w-3" />
                {membersCount} membros
              </div>
            ) : null}
          </div>
        </motion.article>
      );
    }

    if (variant === "row") {
      const details = [
        categoryInfo.label,
        canViewCount
          ? membersCount === 1
            ? "1 membro"
            : `${membersCount} membros`
          : null,
        !isMember && onJoin && !joinAction.canJoinDirectly
          ? joinAction.buttonLabel.toLowerCase()
          : null,
        group.posting_policy === "admins" ? "só admins publicam" : null,
        isNew ? "novo" : null,
      ].filter(Boolean);

      return (
        <article
          ref={ref}
          data-subject={getGroupSubject(group.category)}
          className={cn(
            "community-subject relative flex min-w-0 items-center gap-3 py-3.5",
            className,
          )}
          aria-label={`Grupo: ${group.name}`}
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary text-sm font-medium text-primary-foreground">
            {resolveAvatarSource(group.avatar_url) ? (
              <img
                src={resolveAvatarSource(group.avatar_url) ?? undefined}
                alt=""
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : (
              <span aria-hidden="true">{categoryInfo.token}</span>
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="min-w-0">
              {/* O botão cobre a linha toda; "Entrar" fica por cima. */}
              <button
                type="button"
                onClick={handleClick}
                className="flex max-w-full items-center gap-1.5 text-left text-base font-medium leading-5 text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
              >
                <span className="line-clamp-2 min-w-0 break-words">
                  {group.name}
                </span>
                {isPrivate ? (
                  <>
                    <Lock
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="sr-only">(restrito)</span>
                  </>
                ) : null}
              </button>
            </h3>
            <p className="mt-0.5 text-sm leading-5 text-muted-foreground">
              {details.join(", ")}
            </p>
            {group.description ? (
              <p className="mt-0.5 hidden truncate text-sm leading-5 text-muted-foreground sm:block">
                {group.description}
              </p>
            ) : null}
          </div>
          {!isMember && onJoin && joinAction.canJoinDirectly ? (
            <Button
              variant="outline"
              onClick={handleJoinClick}
              disabled={joinPending}
              aria-busy={joinPending || undefined}
              aria-label={`${joinLabel} no grupo ${group.name}`}
              className="relative h-11 shrink-0 rounded-full border-transparent bg-accent px-4 text-[0.9375rem] font-medium text-primary hover:border-primary/40 hover:bg-accent hover:text-primary"
            >
              {joinLabel}
            </Button>
          ) : (
            <ChevronRight
              className="h-5 w-5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </article>
      );
    }

    return (
      <motion.article
        ref={ref}
        {...CARD_ANIMATION}
        transition={{
          ...CARD_ANIMATION.transition,
          delay: Math.min(index, 8) * 0.04,
        }}
        whileHover={{ scale: HOVER_SCALE }}
        whileTap={{ scale: TAP_SCALE }}
        onClick={handleClick}
        className={cn(
          "group flex cursor-pointer gap-3 overflow-hidden rounded-xl border border-border/50 bg-card p-3 transition-all duration-200 hover:border-primary/30 hover:shadow-lg",
          className,
        )}
        role="article"
        aria-label={`Grupo: ${group.name}`}
      >
        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-primary/10 to-purple-500/10">
          {resolveAvatarSource(group.avatar_url) ? (
            <img
              src={resolveAvatarSource(group.avatar_url) ?? undefined}
              alt={group.name}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <span className="text-sm font-bold">{categoryInfo.token}</span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h3 className="line-clamp-1 text-sm font-bold text-foreground transition-colors group-hover:text-primary">
                    {group.name}
                  </h3>
                  {isPrivate && (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  )}
                </div>
                <p className={cn("text-xs font-medium", categoryInfo.color)}>
                  {categoryInfo.label}
                </p>
              </div>

              <div className="flex shrink-0 gap-1">
                {isNew && (
                  <Badge className="h-5 border-emerald-500/20 bg-emerald-500/10 text-[10px] font-bold text-emerald-400">
                    <TrendingUp className="h-2.5 w-2.5" />
                  </Badge>
                )}
                {isPopular && (
                  <Badge className="h-5 border-amber-500/20 bg-amber-500/10 text-[10px] font-bold text-amber-400">
                    <Sparkles className="h-2.5 w-2.5" />
                  </Badge>
                )}
              </div>
            </div>

            {group.description && (
              <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                {group.description}
              </p>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            {canViewCount ? (
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Users className="h-3 w-3" />
                  {membersCount}
                </span>
              </div>
            ) : (
              <span />
            )}

            {isMember ? (
              <Badge
                variant="secondary"
                className="h-6 px-2 text-[10px] font-semibold"
              >
                Membro
              </Badge>
            ) : onJoin ? (
              <Button
                size="sm"
                onClick={handleJoinClick}
                disabled={joinPending || !joinAction.canJoinDirectly}
                aria-busy={joinPending || undefined}
                title={joinAction.blockedMessage ?? undefined}
                variant="outline"
                className="h-7 px-3 text-xs font-semibold"
              >
                {joinPending ? "Entrando…" : joinAction.canJoinDirectly ? "Entrar" : joinAction.buttonLabel}
              </Button>
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            )}
          </div>
        </div>
      </motion.article>
    );
  }),
);

GrupoCard.displayName = "GrupoCard";
