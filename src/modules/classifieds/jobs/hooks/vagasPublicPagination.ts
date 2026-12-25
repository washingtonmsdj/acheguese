/**
 * Onda 285B — estado de paginação da listagem pública de vagas.
 *
 * O hook derivava total/hasMore/page da PRIMEIRA página: depois de
 * carregar todas as páginas, hasMore continuava true (botão "Ver mais
 * vagas" eterno, clique sem efeito) e o total nunca refletia a
 * contagem mais recente. A verdade da paginação mora na ÚLTIMA página
 * carregada; o truncamento (carregado < total) é derivado aqui, num
 * juiz único, para a UI sinalizar "mostrando X de Y" em vez de fingir
 * que a lista parcial é a lista inteira.
 */

import type { VagasPaginatedResult } from "../types/vagas.types";

export interface VagasPaginationState {
  /** Total mais recente reportado pelo serviço (nunca menor que o já carregado). */
  total: number;
  /** Última página carregada (1 sem nenhuma página). */
  page: number;
  /** Ainda há página seguinte segundo a última página carregada. */
  hasMore: boolean;
  /** Quantas vagas já estão na tela. */
  loadedCount: number;
  /** A lista exibida é parcial: falta carregar ou o total excede o carregado. */
  isTruncated: boolean;
}

export function deriveVagasPagination(
  pages: readonly VagasPaginatedResult[] | undefined,
): VagasPaginationState {
  const loadedCount = (pages ?? []).reduce(
    (sum, page) => sum + page.vagas.length,
    0,
  );
  const lastPage = pages?.[pages.length - 1];
  if (!lastPage) {
    return { total: 0, page: 1, hasMore: false, loadedCount: 0, isTruncated: false };
  }
  // Contagem pode encolher entre páginas (vaga removida no meio da
  // rolagem): o total exibido nunca fica abaixo do que já está na
  // tela, senão "mostrando 40 de 35" mente nos dois sentidos.
  const total = Math.max(lastPage.total, loadedCount);
  return {
    total,
    page: lastPage.page,
    hasMore: lastPage.hasMore,
    loadedCount,
    isTruncated: lastPage.hasMore || loadedCount < total,
  };
}
