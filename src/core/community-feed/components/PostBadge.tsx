import { PostBadges } from "./UnifiedPostCard/PostBadges";

export type PostType =
  | "pergunta"
  | "discussao"
  | "recomendacao"
  | "enquete"
  | "achados"
  | "achados_e_perdidos"
  | "alerta"
  | "favor"
  | "desapego"
  | "classificado"
  | "civic_report";

interface PostBadgeProps {
  type: PostType;
  isVerified?: boolean;
}

/** Mesma etiqueta do cartão do mural; aqui só o nome antigo de "achados" muda. */
export function PostBadge({ type }: PostBadgeProps) {
  return (
    <PostBadges postType={type === "achados_e_perdidos" ? "achados" : type} />
  );
}
