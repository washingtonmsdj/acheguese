/**
 * Estado honesto da fila de reports de corridas (onda296a).
 *
 * O servico propaga erro de leitura (290b), mas a pagina ignorava
 * `isError`: falha virava "Nenhum report encontrado" e as estatisticas
 * sumiam sem aviso — fila de moderacao aparentemente limpa. Erro nunca
 * e vazio: so a leitura provada com zero itens afirma fila vazia, e
 * dado antigo com erro de atualizacao e exibido como desatualizado.
 */
export type AdminReportsListState = "loading" | "error" | "empty" | "ready";
export type AdminReportsStatsState = "loading" | "error" | "ready";

export interface AdminReportsStateInput {
  reportsLoading: boolean;
  reportsError: boolean;
  /** Itens apos o filtro de busca; so e provado sem erro de leitura. */
  filteredCount: number;
  /** Ha lista de uma leitura anterior ainda em tela. */
  hasReports: boolean;
  statsLoading: boolean;
  statsError: boolean;
  hasStats: boolean;
}

export interface AdminReportsState {
  list: AdminReportsListState;
  /** Lista antiga visivel, mas a atualizacao falhou. */
  listStaleError: boolean;
  stats: AdminReportsStatsState;
  /** Estatisticas antigas visiveis, mas a atualizacao falhou. */
  statsStaleError: boolean;
}

export function resolveAdminReportsState(
  input: AdminReportsStateInput,
): AdminReportsState {
  const listStaleError = input.reportsError && input.hasReports;
  const statsStaleError = input.statsError && input.hasStats;

  const list: AdminReportsListState = input.reportsLoading
    ? "loading"
    : input.reportsError && !input.hasReports
      ? "error"
      : input.filteredCount === 0
        ? "empty"
        : "ready";

  const stats: AdminReportsStatsState = input.statsLoading
    ? "loading"
    : input.statsError && !input.hasStats
      ? "error"
      : "ready";

  return { list, listStaleError, stats, statsStaleError };
}
