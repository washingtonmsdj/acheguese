import React from "react";
import { memo } from "react";
import { Button } from "@/shared/components/ui/button";
import { Heart, ThumbsUp, MessageCircle, Send, Bookmark } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import { type PostType } from "@/shared/constants/postTypeConfig";
const ACTION =
  "h-11 min-w-11 shrink-0 gap-1.5 [&_svg]:size-5 rounded-full px-2.5 text-sm font-normal tabular-nums text-foreground/80 hover:bg-muted hover:text-foreground";

interface PostActionsProps {
  postType: PostType;

  // Estados
  isLiked: boolean;
  isSaved: boolean;
  isProcessing: boolean;

  // Contadores
  likesCount: number;
  upvotesCount?: number;
  commentsCount: number;

  // Handlers
  onLike: () => void;
  onUpvote?: () => void;
  onComment: () => void;
  onSave: () => void;
  onShare: () => void;
}

/**
 * Barra de ações do post
 * Inclui botões de curtir, comentar, compartilhar e salvar
 *
 * @component
 */
export const PostActions = memo<PostActionsProps>(
  ({
    postType,
    isLiked,
    isSaved,
    isProcessing,
    likesCount,
    upvotesCount = 0,
    commentsCount,
    onLike,
    onUpvote,
    onComment,
    onSave,
    onShare,
  }) => {
    const isCivicReport = (postType as string) === "civic_report";
    const likeCount = isCivicReport ? upvotesCount : likesCount;
    // Ativo/pressionado é o estado do próprio usuário (ele apoiou/curtiu),
    // nunca "o contador é maior que zero" — com contador > 0 o botão
    // aparecia pressionado pra todo mundo (onda 7).
    const isLikeActive = isLiked;

    return (
      <div
        className="-ml-2.5 mt-1 flex min-w-0 items-center justify-between"
        role="group"
        aria-label="Ações do post"
      >
        <div className="flex min-w-0 items-center">
          {/* Like/Upvote */}
          <Button
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              if (isCivicReport) {
                onUpvote?.();
              } else {
                onLike();
              }
            }}
            disabled={isProcessing}
            className={cn(
              ACTION,
              isLikeActive && "text-destructive hover:text-destructive",
            )}
            aria-label={
              isCivicReport
                ? `Apoiar problema cívico. ${likeCount} apoios`
                : isLiked
                  ? `Remover curtida. ${likeCount} curtidas`
                  : `Curtir post. ${likeCount} curtidas`
            }
            aria-pressed={isLikeActive}
          >
            {isCivicReport ? (
              <>
                <ThumbsUp
                  className={`h-5 w-5 ${isLikeActive ? "fill-current" : ""}`}
                  aria-hidden="true"
                />
                <span aria-hidden="true">{likeCount}</span>
              </>
            ) : (
              <>
                <Heart
                  className={`h-5 w-5 ${isLiked ? "fill-current" : ""}`}
                  aria-hidden="true"
                />
                <span aria-hidden="true">{likeCount}</span>
              </>
            )}
          </Button>

          {/* Comentar */}
          <Button
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              onComment();
            }}
            className={ACTION}
            aria-label={`Comentar no post. ${commentsCount} comentários`}
          >
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
            <span aria-hidden="true">{commentsCount}</span>
          </Button>

          {/* Compartilhar */}
          <Button
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              onShare();
            }}
            className={cn(ACTION, "px-2.5")}
            aria-label="Compartilhar post"
          >
            <Send aria-hidden="true" />
          </Button>
        </div>

        <div className="-mr-2.5 flex shrink-0 items-center">
          {/* Salvar */}
          <Button
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              onSave();
            }}
            disabled={isProcessing}
            className={cn(
              ACTION,
              "w-11 px-0",
              isSaved && "text-primary hover:text-primary",
            )}
            aria-label={isSaved ? "Remover dos salvos" : "Salvar post"}
            aria-pressed={isSaved}
          >
            <Bookmark
              className={`h-5 w-5 ${isSaved ? "fill-current" : ""}`}
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>
    );
  },
);

PostActions.displayName = "PostActions";
