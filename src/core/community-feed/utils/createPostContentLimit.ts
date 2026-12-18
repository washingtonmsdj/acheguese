import { POST_LIMITS } from "@/shared/constants/socialContent";

/**
 * Teto de conteúdo do composer (onda 344B).
 *
 * O conteúdo persistido é julgado por `createPostMutationSchema` /
 * `updatePostSchema` com `POST_LIMITS.MAX_CONTENT_LENGTH`. Nos intents
 * estruturados o conteúdo é prefixo + descrição, então o teto da
 * descrição desconta o prefixo — sem isso o composer aprovava texto
 * que a mutação recusava com erro genérico, e o intent genérico
 * usava um 2000 hardcoded que barrava post válido de até 5000.
 */
export function buildPrefixedPostContent(
  prefix: string,
  description: string,
): string {
  return `${prefix}${description.trim()}`;
}

export function resolveDescriptionMaxLength(contentPrefix: string): number {
  return Math.max(
    0,
    POST_LIMITS.MAX_CONTENT_LENGTH - contentPrefix.length,
  );
}

export function isPostContentWithinLimit(content: string): boolean {
  return content.trim().length <= POST_LIMITS.MAX_CONTENT_LENGTH;
}
