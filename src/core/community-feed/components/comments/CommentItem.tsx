import React from "react";
import { motion } from "framer-motion";
import { MoreHorizontal, Flag, Trash2 } from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  formatPostAge,
  getAvatarTint,
} from "@/core/community-feed/utils/postPresentation";
import { INLINE_STYLES } from "@/core/community-feed/styles/communityDesignSystem";
import { getInitials } from "@/shared/utils/formatters";
import { UserText } from "@/shared/components/UserText";

interface CommentItemProps {
  comment: {
    id: string;
    author_profile_id: string;
    author_name: string;
    author_avatar?: string;
    content: string;
    created_at: string;
  };
  isReply?: boolean;
  isOwnComment: boolean;
  canDelete: boolean;
  isLiked: boolean;
  likesCount: number;
  isProcessing: boolean;
  currentUserId?: string;
  onLike: (commentId: string) => void;
  onReply?: (id: string, name: string) => void;
  onDelete: (commentId: string) => void;
  onReport: (commentId: string) => void;
}

export function CommentItem({
  comment,
  isReply = false,
  isOwnComment,
  canDelete,
  isLiked,
  likesCount,
  isProcessing,
  currentUserId,
  onLike,
  onReply,
  onDelete,
  onReport,
}: CommentItemProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`${isReply ? "ml-8 sm:ml-12" : ""}`}
    >
      <div className="flex gap-2.5">
        {/* Avatar */}
        <Avatar className="w-9 h-9 flex-shrink-0">
          <AvatarImage src={comment.author_avatar} alt="" />
          <AvatarFallback
            className="community-avatar text-sm font-semibold"
            data-tint={getAvatarTint(comment.author_name)}
          >
            {getInitials(comment.author_name)}
          </AvatarFallback>
        </Avatar>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="flex items-center gap-2">
            <span
              className="truncate text-[0.9375rem] font-medium"
              style={INLINE_STYLES.textPrimary}
            >
              {comment.author_name}
            </span>
            <span
              className="shrink-0 text-sm"
              style={INLINE_STYLES.textSecondary}
            >
              {formatPostAge(comment.created_at)}
            </span>

            {/* Menu */}
            {currentUserId && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Mais opções do comentário"
                    className="-my-3 -mr-2 ml-auto flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted"
                  >
                    <MoreHorizontal
                      className="h-4 w-4"
                      style={INLINE_STYLES.textSecondary}
                    />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="rounded-lg border">
                  {canDelete && (
                    <DropdownMenuItem
                      onClick={() => onDelete(comment.id)}
                      className="min-h-11 cursor-pointer gap-2 text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                      Excluir comentário
                    </DropdownMenuItem>
                  )}
                  {!isOwnComment && (
                    <>
                      {canDelete && <DropdownMenuSeparator />}
                      <DropdownMenuItem
                        onClick={() => onReport(comment.id)}
                        className="min-h-11 cursor-pointer gap-2 text-destructive"
                      >
                        <Flag className="h-4 w-4" />
                        Denunciar
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          {/* Comment text */}
          <UserText
            text={comment.content}
            className="break-words text-base leading-6"
            style={INLINE_STYLES.textPrimary}
          />

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => onLike(comment.id)}
              disabled={isProcessing}
              className="-ml-2 flex min-h-11 min-w-11 items-center gap-1.5 px-2 text-sm font-medium text-primary disabled:opacity-50"
              style={isLiked ? undefined : INLINE_STYLES.textSecondary}
              aria-label={
                isLiked ? "Remover curtida do comentário" : "Curtir comentário"
              }
              aria-pressed={isLiked}
            >
              {isLiked ? "Curtido" : "Curtir"}
              {likesCount > 0 ? <span>{likesCount}</span> : null}
            </button>

            {!isReply && onReply && currentUserId && (
              <button
                onClick={() => onReply(comment.id, comment.author_name)}
                className="flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium hover:text-primary"
                style={INLINE_STYLES.textSecondary}
              >
                Responder
              </button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
