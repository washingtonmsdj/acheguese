/**
 * Busca textual do feed da comunidade.
 *
 * Regra única: comparação sem acento, sem caixa e com espaços colapsados,
 * multi-termo (todos os termos precisam casar). Casa conteúdo, descrição,
 * autor, local e tags da publicação já carregada — nunca inventa resultado
 * nem busca fora do território já resolvido pela página.
 */

export interface CommunityFeedSearchablePost {
  content?: string | null;
  description?: string | null;
  title?: string | null;
  summary?: string | null;
  author_name?: string | null;
  location?: string | { name?: string | null } | null;
  tags?: readonly string[] | null;
}

export function normalizeFeedSearchText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function buildPostSearchText(post: CommunityFeedSearchablePost): string {
  const locationName =
    typeof post.location === "string"
      ? post.location
      : (post.location?.name ?? "");
  const parts = [
    post.content ?? "",
    post.description ?? "",
    post.title ?? "",
    post.summary ?? "",
    post.author_name ?? "",
    locationName,
    ...(post.tags ?? []),
  ];
  return normalizeFeedSearchText(parts.join(" "));
}

/**
 * Filtro por tag clicada no card/detalhe: casa só a tag exata
 * (sem acento, caixa ou "#"), nunca substring nem conteúdo.
 * Tag vazia/nula = sem filtro.
 */
export function filterPostsByTag<T extends CommunityFeedSearchablePost>(
  posts: readonly T[],
  tag: string | null | undefined,
): T[] {
  const wanted = normalizeFeedSearchText(tag).replace(/^#+/, "").trim();
  if (!wanted) return [...posts];
  return posts.filter((post) =>
    (post.tags ?? []).some(
      (candidate) =>
        normalizeFeedSearchText(candidate).replace(/^#+/, "").trim() ===
        wanted,
    ),
  );
}

export function filterPostsBySearchText<T extends CommunityFeedSearchablePost>(
  posts: readonly T[],
  query: string | null | undefined,
): T[] {
  const terms = normalizeFeedSearchText(query).split(" ").filter(Boolean);
  if (terms.length === 0) return [...posts];
  return posts.filter((post) => {
    const haystack = buildPostSearchText(post);
    return terms.every((term) => haystack.includes(term));
  });
}
