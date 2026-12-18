/**
 * Estado honesto das listas da moderação de alertas comunitários.
 *
 * Dado ausente (carga inicial ou leitura ainda não concluída) nunca é
 * fila vazia: "nenhum alerta sob revisão" / "nenhum termo bloqueado"
 * só podem ser afirmados com leitura provada (array, mesmo vazio).
 * Com dado já provado, um refetch não apaga a lista (stale visível).
 */
export type AdminCommunityAlertsListState = "pending" | "empty" | "ready";

export function adminCommunityAlertsListState<T>(
  items: readonly T[] | undefined,
): AdminCommunityAlertsListState {
  if (items === undefined) return "pending";
  return items.length === 0 ? "empty" : "ready";
}
