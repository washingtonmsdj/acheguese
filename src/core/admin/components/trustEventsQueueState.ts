/**
 * SSOT do estado de leitura da fila de confianca (TrustEventsQueue).
 *
 * Regras (erro nunca vira vazio; teto nunca vira total):
 * - Sem nenhuma leitura provada, falha e estado de erro — a fila
 *   nao pode afirmar "nenhum evento".
 * - Com leitura provada anterior, falha de atualizacao/pagina
 *   mantem a lista visivel marcada como desatualizada.
 * - Vazio so e verdade apos leitura provada com zero itens.
 * - A RPC `list_trust_events_admin` ordena (created_at desc,
 *   id desc) e aceita cursor (p_before_created_at, p_before_id):
 *   pagina cheia gera cursor no ultimo item; pagina curta/vazia
 *   prova o fim. Sem isso, o teto de pagina escondia eventos
 *   antigos e as contagens afirmavam o total da fila.
 */

export const TRUST_EVENTS_QUEUE_PAGE_SIZE = 120;

export interface TrustEventsQueueCursor {
  createdAt: string;
  id: string;
}

export type TrustEventsQueueLoadState =
  | "loading"
  | "error"
  | "stale"
  | "ready";

export function resolveTrustEventsQueueState(input: {
  hasLoaded: boolean;
  loading: boolean;
  loadError: boolean;
}): TrustEventsQueueLoadState {
  if (input.loading && !input.hasLoaded) return "loading";
  if (input.loadError && !input.hasLoaded) return "error";
  if (input.loadError && input.hasLoaded) return "stale";
  return "ready";
}

export function nextTrustEventsCursor(
  page: ReadonlyArray<{ id: string; created_at: string }>,
  pageSize: number = TRUST_EVENTS_QUEUE_PAGE_SIZE,
): TrustEventsQueueCursor | null {
  if (page.length < pageSize) return null;
  const last = page[page.length - 1];
  if (!last) return null;
  return { createdAt: last.created_at, id: last.id };
}

export function mergeTrustEventPages<T extends { id: string }>(
  existing: ReadonlyArray<T>,
  page: ReadonlyArray<T>,
): T[] {
  const seen = new Set(existing.map((event) => event.id));
  const merged = [...existing];
  for (const event of page) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    merged.push(event);
  }
  return merged;
}
