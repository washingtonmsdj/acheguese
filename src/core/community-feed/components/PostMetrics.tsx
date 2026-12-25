import React, { memo } from "react";
import {
  Heart,
  MessageSquare,
  CheckCircle,
  Bookmark,
  Share2,
  Flag,
} from "lucide-react";
import { INLINE_STYLES } from "@/core/community-feed/styles/communityDesignSystem";
/**
 * Métricas do post (curtidas, comentários, compartilhamentos, confirmações)
 * Agora são clicáveis e funcionam como botões de ação
 *
 * Design System:
 * - Texto em cor de apoio do tema
 * - Hover com destaque
 *
 * Performance:
 * - Memoizado para evitar re-renders desnecessários
 */

interface PostMetricsProps {
  likesCount: number;
  commentsCount: number;
  sharesCount?: number;
  confirmationsCount?: number;
  showConfirmations?: boolean;
  isLiked?: boolean;
  isSaved?: boolean;
  disabled?: boolean;
  onLike?: () => void;
  onComment?: () => void;
  onSave?: () => void;
  onShare?: () => void;
  onReport?: () => void;
}

export const PostMetrics = memo(function PostMetrics({
  likesCount,
  commentsCount,
  sharesCount = 0,
  confirmationsCount = 0,
  showConfirmations = false,
  isLiked = false,
  isSaved = false,
  disabled = false,
  onLike,
  onComment,
  onSave,
  onShare,
  onReport,
}: PostMetricsProps) {
  return (
    <div className="flex items-center justify-between w-full">
      {/* Métricas clicáveis à esquerda */}
      <div className="flex items-center gap-1 text-sm">
        {/* Curtidas: sem handler, metrica estatica (botao morto nao) */}
        {onLike ? (
        <button
          type="button"
          onClick={onLike}
          disabled={disabled}
          className={`-ml-2 flex min-h-11 min-w-11 items-center gap-1.5 px-2 hover:text-destructive transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
            isLiked ? "text-destructive" : ""
          }`}
          style={!isLiked ? INLINE_STYLES.textSecondary : undefined}
          aria-label={
            isLiked
              ? `Remover curtida. ${likesCount} curtidas`
              : `Curtir. ${likesCount} curtidas`
          }
          aria-pressed={isLiked}
        >
          <Heart className={`h-5 w-5 ${isLiked ? "fill-current" : ""}`} />
          {likesCount > 0 ? (
            <span className="font-medium">{likesCount}</span>
          ) : (
            <span className="text-sm">Curtir</span>
          )}
        </button>
        ) : (
          <span
            className="flex items-center gap-1.5"
            style={!isLiked ? INLINE_STYLES.textSecondary : undefined}
          >
            <Heart className={`h-5 w-5 ${isLiked ? "fill-current text-destructive" : ""}`} />
            {likesCount > 0 ? (
              <span className="font-medium">{likesCount}</span>
            ) : (
              <span className="text-sm">Curtir</span>
            )}
          </span>
        )}

        {/* Comentários */}
        {onComment ? (
        <button
          type="button"
          onClick={onComment}
          disabled={disabled}
          className="flex min-h-11 min-w-11 items-center gap-1.5 px-2 hover:text-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          style={INLINE_STYLES.textSecondary}
          aria-label={`Comentar. ${commentsCount} comentários`}
        >
          <MessageSquare className="h-5 w-5" />
          {commentsCount > 0 ? (
            <span className="font-medium">{commentsCount}</span>
          ) : (
            <span className="text-sm">Comentar</span>
          )}
        </button>
        ) : (
          <span
            className="flex items-center gap-1.5"
            style={INLINE_STYLES.textSecondary}
          >
            <MessageSquare className="h-5 w-5" />
            {commentsCount > 0 ? (
              <span className="font-medium">{commentsCount}</span>
            ) : (
              <span className="text-sm">Comentar</span>
            )}
          </span>
        )}

        {/* Confirmações (apenas para alertas) */}
        {showConfirmations && (
          <div
            className="flex items-center gap-1.5"
            style={INLINE_STYLES.textSecondary}
            title="Confirmações da comunidade"
          >
            <CheckCircle className="h-5 w-5" />
            <span className="font-medium">{confirmationsCount}</span>
          </div>
        )}
      </div>

      {/* Ações secundárias à direita */}
      <div
        className="flex items-center gap-1"
        style={INLINE_STYLES.textSecondary}
      >
        {/* Compartilhar: unico botao, rotulo honesto. O handler e o
            sharePost SSOT (Web Share/clipboard); nao existe repost nem
            envio por mensagem por tras dele (onda 305B). */}
        {onShare ? (
          <button
            type="button"
            onClick={onShare}
            disabled={disabled}
            className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2 transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Compartilhar post"
          >
            <Share2 className="h-5 w-5" aria-hidden="true" />
            {sharesCount > 0 ? (
              <span className="font-medium">{sharesCount}</span>
            ) : null}
          </button>
        ) : sharesCount > 0 ? (
          <span className="flex items-center gap-1.5 px-2">
            <Share2 className="h-5 w-5" aria-hidden="true" />
            <span className="font-medium">{sharesCount}</span>
          </span>
        ) : null}

        {/* Salvar */}
        {onSave ? (
        <button
          type="button"
          onClick={onSave}
          disabled={disabled}
          className={`flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
            isSaved ? "text-primary" : ""
          }`}
          aria-label={isSaved ? "Remover dos salvos" : "Salvar para depois"}
          aria-pressed={isSaved}
        >
          <Bookmark className={`h-5 w-5 ${isSaved ? "fill-current" : ""}`} />
        </button>
        ) : null}

        {/* Denunciar */}
        {onReport ? (
        <button
          type="button"
          onClick={onReport}
          disabled={disabled}
          className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted hover:text-destructive transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label="Denunciar"
        >
          <Flag className="h-5 w-5" />
        </button>
        ) : null}
      </div>
    </div>
  );
});
