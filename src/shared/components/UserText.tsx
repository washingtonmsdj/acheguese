import { memo, type CSSProperties, type MouseEvent } from "react";

import { cn } from "@/shared/utils/cn";
import { openSafeExternalUrl } from "@/shared/utils/safeRedirect";
import { splitUserTextSegments } from "@/shared/utils/userText";

/**
 * Componente único de leitura de texto livre do usuário (SSOT, onda 276).
 *
 * Toda superfície (post, comentário, chat de grupo, DM da comunidade e
 * modal de DM) renderiza por aqui: `whitespace-pre-wrap` + `break-words`
 * preservam os parágrafos que o composer aceitou, e só `https://`
 * explícito vira âncora — aberta pelo SSOT `openSafeExternalUrl`, com o
 * domínio visível no próprio texto do link. Nenhum HTML do usuário é
 * interpretado: segmentos são filhos React escapados.
 */
interface UserTextProps {
  text: string;
  className?: string;
  style?: CSSProperties;
}

export const UserText = memo(function UserText({
  text,
  className,
  style,
}: UserTextProps) {
  const segments = splitUserTextSegments(text);

  const handleLinkClick = (href: string) => (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    openSafeExternalUrl(href);
  };

  return (
    <p className={cn("whitespace-pre-wrap break-words", className)} style={style}>
      {segments.map((segment, index) =>
        segment.kind === "link" ? (
          <a
            key={index}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-current/50 underline-offset-2 hover:decoration-current"
            onClick={handleLinkClick(segment.href)}
          >
            {segment.value}
          </a>
        ) : (
          <span key={index}>{segment.value}</span>
        ),
      )}
    </p>
  );
});
