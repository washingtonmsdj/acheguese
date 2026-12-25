import React from "react";
import { Send } from "lucide-react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { Textarea } from "@/shared/components/ui/textarea";
import { COMMENT_LIMITS } from "@/shared/constants/socialContent";
import { getInitials } from "@/shared/utils/formatters";
import { getAvatarTint } from "@/core/community-feed/utils/postPresentation";
import { INLINE_STYLES } from "@/core/community/components/styles/communityDesignSystem";

interface CommentsModalComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  replyTo: { id: string; name: string } | null;
  onCancelReply: () => void;
  submitting: boolean;
  userAvatar?: string;
  userName?: string;
  isLoggedIn: boolean;
  canComment?: boolean;
  blockedMessage?: string;
}

export function CommentsModalComposer({
  value,
  onChange,
  onSubmit,
  replyTo,
  onCancelReply,
  submitting,
  userAvatar,
  userName,
  isLoggedIn,
  canComment = true,
  blockedMessage = "Confirme seu bairro pra responder por aqui.",
}: CommentsModalComposerProps) {
  const isValid =
    Boolean(value.trim()) && value.length <= COMMENT_LIMITS.MAX_CONTENT_LENGTH;
  const remaining = COMMENT_LIMITS.MAX_CONTENT_LENGTH - value.length;
  const canSubmit = isLoggedIn && canComment;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    if (isValid && canSubmit && !submitting) {
      onSubmit();
    }
  };

  const placeholder = !isLoggedIn
    ? "Entre para comentar"
    : !canComment
      ? blockedMessage
      : replyTo
        ? `Responder a ${replyTo.name}`
        : "Comentar";

  return (
    <div className="shrink-0 border-t border-border bg-card px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
      {replyTo && (
        <div className="flex items-center justify-between -mt-2">
          <span className="text-sm" style={INLINE_STYLES.textSecondary}>
            Respondendo a{" "}
            <span className="font-medium text-foreground">{replyTo.name}</span>
          </span>
          <button
            type="button"
            onClick={onCancelReply}
            className="min-h-11 px-2 text-sm font-medium text-primary"
          >
            Cancelar
          </button>
        </div>
      )}

      <div className="flex items-end gap-2.5">
        <Avatar className="mb-[0.1875rem] h-[2.375rem] w-[2.375rem] shrink-0">
          <AvatarImage src={userAvatar} alt="" />
          <AvatarFallback
            className="community-avatar text-[0.9375rem] font-semibold"
            data-tint={getAvatarTint(userName ?? "")}
          >
            {getInitials(userName)}
          </AvatarFallback>
        </Avatar>
        <Textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          disabled={!canSubmit || submitting}
          rows={1}
          maxLength={COMMENT_LIMITS.MAX_CONTENT_LENGTH}
          className="max-h-32 min-h-11 flex-1 resize-none rounded-[1.375rem] border-0 bg-muted px-4 py-2.5 text-base leading-6 text-foreground [field-sizing:content] placeholder:text-muted-foreground"
        />
        <Button
          type="button"
          onClick={onSubmit}
          disabled={!isValid || !canSubmit || submitting}
          aria-label={submitting ? "Enviando comentário" : "Enviar comentário"}
          className="h-11 w-11 shrink-0 rounded-full p-0"
        >
          <Send className="h-5 w-5" aria-hidden="true" />
        </Button>
      </div>
      {remaining <= 50 ? (
        <p
          role="status"
          className="mt-1 text-right text-sm text-muted-foreground"
        >
          {remaining === 1 ? "Falta 1 letra" : `Restam ${remaining} letras`}
        </p>
      ) : null}
    </div>
  );
}
