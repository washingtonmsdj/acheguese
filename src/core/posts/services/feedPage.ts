/**
 * Resolução pura da página do feed territorial (onda 338B).
 *
 * A query busca `limit + 1` linhas cruas e o filtro de seed técnico
 * (`hasTechnicalSeedMarker`) roda no cliente, depois do limit — seed com
 * espaço à esquerda escapa do `ilike '[SEED%'` do SQL. Calcular `hasMore`
 * sobre as linhas já filtradas matava a paginação: uma janela com seed
 * devolvia página curta com `hasMore=false` e os posts reais além da
 * janela ficavam inalcançáveis, como se o feed tivesse acabado.
 *
 * Contrato: `hasMore` nasce da janela crua (`rawRows.length > limit`).
 * O cursor nunca pula post visível não entregue: com excedente visível,
 * fica no último entregue (o excedente volta na próxima página); sem
 * excedente visível, avança além de toda a janela crua (tudo que era
 * visível já foi entregue, o resto é seed).
 */

import { hasTechnicalSeedMarker } from "../utils/publicPostContent";

export interface FeedPageRow {
  id: string;
  created_at: string;
  content: string | null | undefined;
}

export interface FeedPage<T extends FeedPageRow> {
  posts: T[];
  hasMore: boolean;
  /** Linha da qual o próximo cursor é derivado; null quando não há mais. */
  nextCursorRow: T | null;
}

export function resolveFeedPage<T extends FeedPageRow>(
  rawRows: readonly T[],
  limit: number,
): FeedPage<T> {
  const visible = rawRows.filter(
    (row) => !hasTechnicalSeedMarker(row.content),
  );
  const hasMore = rawRows.length > limit;
  const posts = visible.slice(0, limit);

  let nextCursorRow: T | null = null;
  if (hasMore) {
    nextCursorRow =
      visible.length > limit
        ? visible[limit - 1]
        : rawRows[rawRows.length - 1];
  }

  return { posts, hasMore, nextCursorRow };
}
