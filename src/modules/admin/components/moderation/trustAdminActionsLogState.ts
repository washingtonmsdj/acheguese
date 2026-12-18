import type { TrustAdminAction, TrustAdminCursor } from "@/core/trust";

/** Página do audit log; a RPC aceita 1–200 e ordena (created_at, id) desc. */
export const TRUST_ADMIN_ACTIONS_PAGE_SIZE = 50;

export type TrustAdminActionsLogState =
  | "loading"
  | "error"
  | "empty"
  | "ready";

/**
 * Erro de leitura nunca vira "nenhuma ação registrada": sem dado provado o
 * estado é erro; vazio só com leitura provada e zero itens. Com dado já
 * carregado, erro de atualização mantém a lista (marcada desatualizada
 * pelo chamador via `isStale`).
 */
export function resolveTrustAdminActionsLogState(input: {
  isLoading: boolean;
  isError: boolean;
  loadedCount: number;
}): { state: TrustAdminActionsLogState; isStale: boolean } {
  if (input.isLoading && input.loadedCount === 0) {
    return { state: "loading", isStale: false };
  }
  if (input.isError && input.loadedCount === 0) {
    return { state: "error", isStale: false };
  }
  if (input.loadedCount === 0) {
    return { state: "empty", isStale: false };
  }
  return { state: "ready", isStale: input.isError };
}

/**
 * Cursor da próxima página: página cheia pode ter continuação (cursor no
 * último item); página curta prova o fim do log. Sem isto a busca e a
 * contagem afirmavam o total sobre só os 200 mais recentes.
 */
export function nextTrustAdminActionsCursor(
  page: readonly TrustAdminAction[],
  pageSize: number = TRUST_ADMIN_ACTIONS_PAGE_SIZE,
): TrustAdminCursor | undefined {
  if (page.length < pageSize) return undefined;
  const last = page[page.length - 1];
  if (!last) return undefined;
  return { createdAt: last.created_at, id: last.id };
}

/** Busca apenas sobre o já carregado — o chamador deve dizer isso na UI. */
export function filterTrustAdminActions(
  actions: readonly TrustAdminAction[],
  search: string,
): TrustAdminAction[] {
  const term = search.trim().toLowerCase();
  if (!term) return [...actions];
  return actions.filter((item) =>
    [
      item.action_type,
      item.reason,
      item.notes ?? "",
      item.subject_role,
      item.subject_profile_id,
      item.applied_by_profile_id,
    ]
      .join(" ")
      .toLowerCase()
      .includes(term),
  );
}
