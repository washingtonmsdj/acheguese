import { POST_LIMITS } from "@/shared/constants/socialContent";

/**
 * Edição de post existente (onda 321B).
 *
 * O contrato de escrita é só o texto: `postService.updatePost` valida com
 * `updatePostSchema` (`.strict()`, apenas `id` + `content` aparado entre
 * POST_LIMITS.MIN/MAX_CONTENT_LENGTH) e grava só `content`. Tipo, alcance,
 * campos estruturados (enquete/problema/evento/oportunidade) e mídia não
 * são atualizáveis por esse caminho — o modal de edição não pode oferecer
 * esses controles como se fossem salvos.
 */
export function resolveEditedPostContent(content: string): string {
  return content.trim();
}

export function isValidEditedPostContent(content: string): boolean {
  const trimmed = resolveEditedPostContent(content);
  return (
    trimmed.length >= POST_LIMITS.MIN_CONTENT_LENGTH &&
    trimmed.length <= POST_LIMITS.MAX_CONTENT_LENGTH
  );
}
