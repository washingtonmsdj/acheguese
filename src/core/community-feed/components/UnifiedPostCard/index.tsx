import React from "react";

import { useMemo, useCallback, memo } from "react";
import { Building2, Home, type LucideIcon } from "lucide-react";
import { usePostInteractions } from "@/core/posts/hooks/usePostInteractions";
import {
  POST_TYPE_CONFIG,
  type PostType,
} from "@/shared/constants/postTypeConfig";
import { type CivicProblemType } from "@/shared/constants/civicProblemTypes";
import {
  type PostStatus,
  type PostUrgency,
} from "@/shared/constants/statusConfig";
import { resolvePostRelativeTime } from "./postRelativeTime";
import {
  getPostTypeTag,
} from "@/core/community-feed/utils/postPresentation";
import { PostHeader } from "./PostHeader";
import { PostBadges, PostSeal } from "./PostBadges";
import { PostContent } from "./PostContent";
import { PostModule, PostModuleButton } from "./PostModule";
import { AlertConfirmation } from "./AlertConfirmation";
import { PostActions } from "./PostActions";
import { COMMUNITY_POST_CARD_COPY } from "@/core/community-feed/utils/communityCopy";
import { logger } from "@/shared/utils/logger";

import { UnifiedPost } from "@/shared/types/posts";

// O alcance normal é o bairro; só rua e cidade merecem um sinal a mais.
const REACH_TAGS = new Map<string, { icon: LucideIcon; label: string }>([
  ["street", { icon: Home, label: COMMUNITY_POST_CARD_COPY.reachStreetLabel }],
  ["city", { icon: Building2, label: COMMUNITY_POST_CARD_COPY.reachCityLabel }],
]);

/** Onde falar com quem publicou é o ponto da publicação, o convite fica à mostra. */
const CONTACT_CALLS = new Map<string, { question: string; action: string }>([
  ["favor", { question: "Dá para ajudar?", action: "Posso ajudar" }],
  ["desapego", { question: "Ficou interessado?", action: "Quero" }],
  ["achados", { question: "Sabe de quem é?", action: "Falar" }],
]);

interface UnifiedPostCardProps {
  post: UnifiedPost;
  currentUserId?: string;

  // Acoes principais
  onLike?: (postId: string) => void;
  onComment?: (postId: string) => void;
  onShare?: (postId: string) => void;
  onSave?: (postId: string) => void;
  onReport?: (postId: string) => void;

  // Acoes especificas
  onUpvote?: (postId: string) => void;
  onConfirm?: (postId: string) => void;
  onPostClick?: (postId: string, post: UnifiedPost) => void;

  // Sistema de mensagens
  onSendMessage?: (postId: string, recipientProfileId: string) => void;

  // Compatibilidade
  onDelete?: (postId: string) => void;
  onEdit?: (postId: string) => void;
  onTagClick?: (tag: string) => void;
}

/**
 * Card unificado para exibicao de posts da comunidade.
 * Suporta multiplos tipos: civic_report, discussao, alerta, recomendacao, etc.
 */
const UnifiedPostCardComponent = ({
  post,
  currentUserId,
  onLike,
  onComment,
  onShare,
  onSave,
  onReport,
  onUpvote,
  onConfirm,
  onPostClick,
  onSendMessage,
  onDelete,
  onEdit,
  onTagClick,
}: UnifiedPostCardProps) => {
  // Hook de interacoes com optimistic updates e Supabase
  const {
    state,
    isProcessing,
    handleLike: likePost,
    handleSave: savePost,
    handleShare: sharePost,
  } = usePostInteractions(post.id, {
    isLiked: post.is_liked || false,
    isSaved: post.is_saved || false,
    likesCount: post.likes_count,
  });

  // Sem contador local de upvotes: o apoio do post cívico é o engajamento
  // real do post (state de usePostInteractions — likesCount/isLiked vindos
  // do banco e do toggle persistido). O contador local antigo somava +1 a
  // cada clique, sem toggle, sem estado do usuário e sem persistir nada
  // (onda 7).

  // Memoizar tipo efetivo do post
  const effectiveType = useMemo((): PostType => {
    if (post.type !== "discussao" || !post.tags) {
      return post.type;
    }

    const newTypeTags: PostType[] = ["achados", "favor", "evento", "desapego"];
    const foundNewType = post.tags.find((tag) =>
      newTypeTags.includes(tag as PostType),
    );

    return (foundNewType as PostType) || post.type;
  }, [post.type, post.tags]);

  // Memoizar configuração do tipo
  const typeConfig = useMemo(
    () =>
      Object.entries(POST_TYPE_CONFIG).find(
        ([key]) => key === effectiveType,
      )?.[1] ?? POST_TYPE_CONFIG["discussao"],
    [effectiveType],
  );

  const reach = post.reach ? REACH_TAGS.get(post.reach) : undefined;
  const ReachIcon = reach?.icon;
  const reachLabel = reach?.label;

  const contact = CONTACT_CALLS.get(effectiveType);

  const isOwnPost = currentUserId === post.author_profile_id;
  const showMessageButton = currentUserId && !isOwnPost && onSendMessage;

  // Memoizar conteudo do post
  const postContent = useMemo(
    () => post.content || post.description || "",
    [post.content, post.description],
  );

  // Memoizar image do post
  const postImage = useMemo(() => {
    if (post.images && post.images.length > 0) {
      return post.images[0];
    }
    return post.image_url;
  }, [post.images, post.image_url]);

  // Memoizar localizacao formatada.
  // SSOT: prioriza location.name do JOIN e usa fallback unico padronizado.
  const formattedLocation = useMemo(() => {
    if (
      post.location &&
      typeof post.location === "object" &&
      "name" in post.location
    ) {
      return post.location.name;
    }
    if (post.location && typeof post.location === "string") {
      return post.location;
    }
    return COMMUNITY_POST_CARD_COPY.locationFallback;
  }, [post.location]);

  // Memoizar tempo relativo (timestamp não provado não derruba o feed)
  const relativeTime = useMemo(
    () => resolvePostRelativeTime(post.created_at),
    [post.created_at],
  );

  // Memoizar iniciais do autor
  const authorInitials = useMemo(() => {
    if (!post.author_name) return "U";
    return post.author_name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  }, [post.author_name]);

  // Handlers com optimistic updates
  const handleLike = useCallback(() => {
    if (import.meta.env.DEV) {
      logger.info("[UnifiedPostCard] Like action", { postId: post.id });
    }
    if (onLike) {
      onLike(post.id);
      return;
    }

    likePost();
  }, [likePost, onLike, post.id]);

  const handleUpvote = useCallback(() => {
    if (import.meta.env.DEV) {
      logger.info("[UnifiedPostCard] Upvote action", { postId: post.id });
    }
    if (onUpvote) {
      onUpvote(post.id);
      return;
    }

    likePost();
  }, [likePost, onUpvote, post.id]);

  const handleSave = useCallback(() => {
    if (import.meta.env.DEV) {
      logger.info("[UnifiedPostCard] Save action", { postId: post.id });
    }
    if (onSave) {
      onSave(post.id);
      return;
    }

    savePost();
  }, [savePost, onSave, post.id]);

  const handleShare = useCallback(() => {
    if (import.meta.env.DEV) {
      logger.info("[UnifiedPostCard] Share action", { postId: post.id });
    }
    if (onShare) {
      onShare(post.id);
      return;
    }

    sharePost();
  }, [sharePost, onShare, post.id]);

  const handleCardClick = useCallback(() => {
    onPostClick?.(post.id, post);
  }, [onPostClick, post]);

  const handleSendMessage = useCallback(() => {
    onSendMessage?.(post.id, post.author_profile_id);
  }, [onSendMessage, post.id, post.author_profile_id]);

  const handleComment = useCallback(() => {
    onComment?.(post.id);
  }, [onComment, post.id]);

  const handleConfirm = useCallback(() => {
    onConfirm?.(post.id);
  }, [onConfirm, post.id]);

  const handleEdit = useCallback(() => {
    onEdit?.(post.id);
  }, [onEdit, post.id]);

  const handleDelete = useCallback(() => {
    onDelete?.(post.id);
  }, [onDelete, post.id]);

  const handleReport = useCallback(() => {
    onReport?.(post.id);
  }, [onReport, post.id]);

  return (
    <article
      className="border-t border-border pb-1 pt-3.5 text-foreground"
      aria-label={`Post de ${post.author_name}: ${typeConfig.badge}`}
    >
      <PostHeader
        authorProfileId={post.author_profile_id}
        authorName={post.author_name}
        authorAvatar={post.author_avatar}
        authorInitials={authorInitials}
        isVerifiedResident={post.is_verified_resident}
        location={formattedLocation}
        relativeTime={relativeTime.label}
        createdAt={relativeTime.dateTime}
        isOwnPost={isOwnPost}
        typeTag={
          getPostTypeTag(effectiveType) ? (
            <PostBadges postType={effectiveType} />
          ) : null
        }
        seal={<PostSeal postType={effectiveType} />}
        reachTag={
          ReachIcon && reachLabel ? (
            <span
              className="inline-flex shrink-0"
              data-testid="reach-badge"
              title={`${COMMUNITY_POST_CARD_COPY.reachVisibilityPrefix} ${reachLabel}`}
            >
              <ReachIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">
                {COMMUNITY_POST_CARD_COPY.reachVisibilityPrefix} {reachLabel}
              </span>
            </span>
          ) : null
        }
        onEdit={onEdit ? handleEdit : undefined}
        onDelete={onDelete ? handleDelete : undefined}
        onReport={onReport ? handleReport : undefined}
        onSendMessage={showMessageButton ? handleSendMessage : undefined}
      />

      <div
        className="mt-1.5 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleCardClick();
          }
        }}
        tabIndex={0}
        role="button"
        aria-label={COMMUNITY_POST_CARD_COPY.openPostDetailsAriaLabel}
      >
        <PostContent
          postType={post.type}
          content={postContent}
          image={postImage}
          civicType={post.civic_type as CivicProblemType | undefined}
          status={post.status as PostStatus | undefined}
          urgency={post.urgency as PostUrgency | undefined}
          contentIntent={post.content_intent}
          displayFormat={post.display_format}
          contentPayload={post.content_payload}
          tags={post.tags}
          onTagClick={onTagClick}
        />
      </div>

      {(post.type as string) === "alerta" &&
        post.confirmations_count !== undefined && (
          <AlertConfirmation
            confirmationsCount={post.confirmations_count}
            hasUserConfirmed={post.has_user_confirmed}
            onConfirm={onConfirm ? handleConfirm : undefined}
          />
        )}

      {contact && showMessageButton ? (
        <PostModule subject={effectiveType} label={contact.question}>
          <PostModuleButton onClick={handleSendMessage}>
            {contact.action}
          </PostModuleButton>
        </PostModule>
      ) : null}

      <PostActions
        postType={post.type}
        isLiked={state.isLiked}
        isSaved={state.isSaved}
        isProcessing={isProcessing}
        likesCount={state.likesCount}
        upvotesCount={state.likesCount}
        commentsCount={post.comments_count}
        onLike={handleLike}
        onUpvote={handleUpvote}
        onComment={handleComment}
        onSave={handleSave}
        onShare={handleShare}
      />
    </article>
  );
};

// Memoizar componente para evitar re-renders desnecessários
export const UnifiedPostCard = memo(UnifiedPostCardComponent);

// Adicionar displayName para debugging
UnifiedPostCard.displayName = "UnifiedPostCard";

// Exportar subcomponentes para uso individual se necessário
export { PostHeader, PostBadges, PostContent, AlertConfirmation, PostActions };
