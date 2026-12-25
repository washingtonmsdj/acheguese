import React, { memo } from "react";
import { Flag, MoreHorizontal, Send, Shield } from "lucide-react";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

import { getAvatarTint } from "@/core/community-feed/utils/postPresentation";

interface PostHeaderProps {
  authorProfileId: string;
  authorName: string;
  authorAvatar?: string;
  authorInitials: string;
  isVerifiedResident?: boolean;
  location: string;
  relativeTime: string;
  createdAt?: string;
  isOwnPost: boolean;
  /** Tipo da publicação, antes do bairro. */
  typeTag?: React.ReactNode;
  /** Selo do assunto sobre a foto. */
  seal?: React.ReactNode;
  /** Alcance da publicação, depois do tempo. */
  reachTag?: React.ReactNode;
  onEdit?: () => void;
  onDelete?: () => void;
  onReport?: () => void;
  onSendMessage?: () => void;
}

/** Quem publicou; embaixo, o que é, de onde e quando. */
export const PostHeader = memo<PostHeaderProps>(
  ({
    authorName,
    authorAvatar,
    authorInitials,
    isVerifiedResident,
    location,
    relativeTime,
    createdAt,
    isOwnPost,
    typeTag,
    seal,
    reachTag,
    onEdit,
    onDelete,
    onReport,
    onSendMessage,
  }) => {
    const hasMenu = isOwnPost
      ? Boolean(onEdit || onDelete)
      : Boolean(onReport || onSendMessage);

    return (
      <div className="flex min-w-0 items-start gap-3">
        <span className="relative shrink-0">
          <Avatar className="h-[2.375rem] w-[2.375rem] ">
            <AvatarImage src={authorAvatar} alt="" />
            <AvatarFallback
              className="community-avatar text-[0.9375rem] font-semibold"
              data-tint={getAvatarTint(authorName)}
            >
              {authorInitials}
            </AvatarFallback>
          </Avatar>
          {seal}
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[0.9375rem] font-medium leading-5 text-foreground">
              {authorName}
            </span>
            {isVerifiedResident ? (
              <Shield
                className="h-4 w-4 shrink-0 text-primary"
                aria-label="Morador verificado"
                role="img"
              />
            ) : null}
          </p>
          <div className="mt-0.5 flex min-w-0 items-center text-sm leading-5 text-muted-foreground">
            {typeTag ? (
              <span className="mr-2 inline-flex shrink-0">{typeTag}</span>
            ) : null}
            <span className="min-w-0 truncate">{location}</span>
            <span aria-hidden="true">,&nbsp;</span>
            <time dateTime={createdAt} className="shrink-0">
              {relativeTime}
            </time>
            {reachTag ? (
              <span className="ml-2 inline-flex shrink-0">{reachTag}</span>
            ) : null}
          </div>
        </div>

        {hasMenu ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="-mr-2.5 -mt-1 h-11 w-11 shrink-0 rounded-full p-0 text-muted-foreground"
                aria-label="Mais opções do post"
              >
                <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {isOwnPost ? (
                <>
                  {onEdit ? (
                    <DropdownMenuItem onClick={onEdit} className="min-h-11">
                      Editar
                    </DropdownMenuItem>
                  ) : null}
                  {onDelete ? (
                    <DropdownMenuItem
                      onClick={onDelete}
                      className="min-h-11 text-destructive"
                    >
                      Excluir
                    </DropdownMenuItem>
                  ) : null}
                </>
              ) : (
                <>
                  {onSendMessage ? (
                    <DropdownMenuItem
                      onClick={onSendMessage}
                      className="min-h-11"
                    >
                      <Send className="mr-2 h-4 w-4" aria-hidden="true" />
                      Enviar mensagem
                    </DropdownMenuItem>
                  ) : null}
                  {onReport ? (
                    <DropdownMenuItem
                      onClick={onReport}
                      className="min-h-11 text-destructive"
                    >
                      <Flag className="mr-2 h-4 w-4" aria-hidden="true" />
                      Denunciar
                    </DropdownMenuItem>
                  ) : null}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    );
  },
);

PostHeader.displayName = "PostHeader";
