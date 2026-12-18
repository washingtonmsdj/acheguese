/**
 * Onda 282 — paginação de "relacionados" (classificados/empresas).
 *
 * Contrato único das duas superfícies:
 * - a leitura busca pageSize+1 linhas; a linha extra só prova que há
 *   próxima página (hasMore) e nunca é exibida;
 * - `total` vem do count exact da primeira página (sem cursor): é o
 *   total honesto do conjunto, não o tamanho da página nem o resto
 *   após o cursor. Páginas seguintes carregam o count do restante,
 *   por isso quem acumula mantém o total da primeira página;
 * - erro de leitura NÃO vira página vazia: os serviços lançam e a UI
 *   distingue erro (com retry) de vazio legítimo (total 0).
 */

export interface RelatedPage<TItem, TCursor> {
  items: TItem[];
  /** Count exact do conjunto na página sem cursor; null se ausente. */
  total: number | null;
  nextCursor: TCursor | null;
  hasMore: boolean;
}

export function normalizeRelatedPageSize(
  value: number | undefined | null,
  fallback: number,
  max: number,
): number {
  if (value == null || typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.min(max, Math.trunc(value)));
}

/**
 * Monta a página a partir das linhas buscadas com limite pageSize+1.
 * `count` é o count exact retornado junto da leitura (pode ser null
 * quando o backend não o fornece — total fica null, nunca inventado).
 */
export function buildRelatedPage<TItem, TCursor>(
  fetched: readonly TItem[],
  pageSize: number,
  count: number | null | undefined,
  cursorOf: (item: TItem) => TCursor,
): RelatedPage<TItem, TCursor> {
  const hasMore = fetched.length > pageSize;
  const items = hasMore ? fetched.slice(0, pageSize) : [...fetched];
  const last = items[items.length - 1];
  return {
    items,
    total:
      typeof count === "number" && Number.isFinite(count) && count >= 0
        ? Math.trunc(count)
        : null,
    nextCursor: hasMore && last !== undefined ? cursorOf(last) : null,
    hasMore,
  };
}

/** Acumula uma página sem duplicar ids já exibidos. */
export function appendRelatedItems<TItem>(
  existing: readonly TItem[],
  page: readonly TItem[],
  idOf: (item: TItem) => string,
): TItem[] {
  const seen = new Set(existing.map(idOf));
  const merged = [...existing];
  for (const item of page) {
    const id = idOf(item);
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(item);
    }
  }
  return merged;
}
