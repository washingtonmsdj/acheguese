import React, { memo } from "react";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { MapPin, MoreVertical, Trash2, Flag, Edit } from "lucide-react";
import { INLINE_STYLES } from "@/core/community-feed/styles/communityDesignSystem";
import { VerifiedResidentBadge } from "@/shared/components/badges";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

/**
 * Cabeçalho do card de post
 *
 * Requirements:
 * - Requirement 5: Estrutura do Card de Post
 *
 * Design System:
 * - Nome do autor na cor de leitura do tema
 * - Localização e timestamp na cor de apoio do tema
 * - Avatar com fallback de iniciais
 *
 * Performance:
 * - Memoizado para evitar re-renders desnecessários
 */

interface PostHeaderProps {
  authorName: string;
  authorAvatar?: string;
  city: string;
  neighborhood: string;
  timestamp: string;
  isVerifiedResident?: boolean;
  isOwnPost?: boolean;
  onDelete?: () => void;
  onEdit?: () => void;
  onReport?: () => void;
}

/**
 * Gera iniciais a partir do name completo
 * Exemplo: "João Silva" -> "JS"
 */
const getInitials = (name: string): string => {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
};

export const PostHeader = memo(function PostHeader({
  authorName,
  authorAvatar,
  city,
  neighborhood,
  timestamp,
  isVerifiedResident = false,
  isOwnPost = false,
  onDelete,
  onEdit,
  onReport,
}: PostHeaderProps) {
  // Sem ação, sem botão: o menu não abre vazio.
  const hasMenu = isOwnPost ? Boolean(onEdit || onDelete) : Boolean(onReport);

  return (
    <div className="flex items-start gap-3">
      <Avatar className="h-10 w-10 ">
        <AvatarImage src={authorAvatar} alt="" />
        <AvatarFallback className="bg-accent text-accent-foreground font-semibold">
          {getInitials(authorName)}
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span
            className="truncate text-base font-semibold"
            style={INLINE_STYLES.textPrimary}
          >
            {authorName}
          </span>
          {isVerifiedResident && <VerifiedResidentBadge size="small" />}
          <span className="text-sm" style={INLINE_STYLES.textSecondary}>
            {timestamp}
          </span>
        </div>

        <div
          className="flex items-center gap-1 text-sm mt-0.5"
          style={INLINE_STYLES.textSecondary}
        >
          <MapPin className="h-3 w-3 flex-shrink-0" />
          <span className="truncate">
            {[neighborhood, city].filter(Boolean).join(", ")}
          </span>
        </div>
      </div>

      {/* Menu de Opções */}
      {hasMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Mais opções do post"
              className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-muted"
            >
              <MoreVertical
                className="w-4 h-4"
                style={INLINE_STYLES.textSecondary}
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="rounded-lg border min-w-[180px]"
          >
            {isOwnPost ? (
              <>
                {onEdit && (
                  <DropdownMenuItem
                    onClick={onEdit}
                    className="min-h-11 cursor-pointer gap-2"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    Editar post
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <>
                    {onEdit ? <DropdownMenuSeparator /> : null}
                    <DropdownMenuItem
                      onClick={onDelete}
                      className="min-h-11 cursor-pointer gap-2 text-destructive"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir post
                    </DropdownMenuItem>
                  </>
                )}
              </>
            ) : (
              <>
                {onReport && (
                  <DropdownMenuItem
                    onClick={onReport}
                    className="min-h-11 cursor-pointer gap-2 text-destructive"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    Denunciar post
                  </DropdownMenuItem>
                )}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
});
