/**
 * Estado de leitura das filas de issues do admin (onda 326A).
 *
 * SSOT: fila vazia so pode ser afirmada com leitura provada (array
 * retornado). Carga em andamento ou dado ainda ausente e "pending",
 * nunca "empty" — senao a moderacao le fila limpa onde nada foi lido.
 */

export type IssuesListState = "pending" | "empty" | "ready";

export function reviewQueueState(input: {
  isLoading: boolean;
  reviewIssues?: readonly unknown[];
}): IssuesListState {
  if (input.isLoading || input.reviewIssues === undefined) return "pending";
  return input.reviewIssues.length === 0 ? "empty" : "ready";
}

export function issuesTableState(input: {
  isLoading: boolean;
  issuesData?: { data?: readonly unknown[] };
}): IssuesListState {
  if (input.isLoading || input.issuesData?.data === undefined) return "pending";
  return input.issuesData.data.length === 0 ? "empty" : "ready";
}

/**
 * Pagina valida para o total provado: filtro/busca que encolhe o
 * resultado nao pode deixar o admin numa pagina alem do fim, vendo
 * tabela vazia como se nao houvesse issues.
 */
export function clampIssuesPage(page: number, totalPages: number): number {
  const lastPage = Math.max(1, Math.floor(totalPages) || 1);
  const safePage = Math.max(1, Math.floor(page) || 1);
  return Math.min(safePage, lastPage);
}
