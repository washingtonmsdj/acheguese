/**
 * Estado de leitura da fila LGPD (`/admin/privacidade`).
 *
 * SSOT puro: erro/carga nunca afirmam fila vazia, dado provado nunca é
 * apagado por erro de atualização e a página só é corrigida sobre total
 * provado (nunca sobre o `total = 0` inventado de carga/erro).
 */

export type PrivacyListReadState =
  | "loading"
  | "error"
  | "stale"
  | "empty"
  | "ready";

export interface PrivacyListReadInput {
  isLoading: boolean;
  isError: boolean;
  /** Há payload de lista já provado (sucesso anterior desta consulta). */
  hasData: boolean;
  itemCount: number;
}

export function privacyListReadState(
  input: PrivacyListReadInput,
): PrivacyListReadState {
  if (input.hasData) {
    if (input.isError) return "stale";
    return input.itemCount === 0 ? "empty" : "ready";
  }
  if (input.isError) return "error";
  // Sem dado provado e sem erro: ainda não leu — nunca "fila vazia".
  return "loading";
}

export interface PrivacyPageClampInput {
  page: number;
  total: number;
  pageSize: number;
  hasData: boolean;
  isFetching: boolean;
  isError: boolean;
}

/**
 * Página corrigida quando a comandada passa do total provado, ou `null`
 * quando nada deve mudar. Em carga/erro/sem dado retorna `null`: corrigir
 * sobre total inventado jogava o operador da página N para a 1 e trocava
 * a fila sob análise sem nenhuma leitura provada.
 */
export function privacyPageClamp(input: PrivacyPageClampInput): number | null {
  if (!input.hasData || input.isFetching || input.isError) return null;
  if (
    !Number.isSafeInteger(input.page) ||
    input.page < 1 ||
    !Number.isSafeInteger(input.total) ||
    input.total < 0 ||
    !Number.isSafeInteger(input.pageSize) ||
    input.pageSize < 1
  ) {
    return null;
  }
  const totalPages = Math.max(1, Math.ceil(input.total / input.pageSize));
  return input.page > totalPages ? totalPages : null;
}

export interface PrivacyTransitionGuardInput {
  detailId: string | null | undefined;
  selectedId: string | null;
  nextStatus: string;
  availableTransitions: readonly string[];
  isDetailError: boolean;
  isDetailFetching: boolean;
}

/**
 * Transição só sobre o pedido selecionado, para status permitido a partir
 * do estado exibido e sem leitura do detalhe em erro/atualização — nunca
 * reaplicar decisão sobre detalhe velho após falha de releitura.
 */
export function canTransitionPrivacyRequest(
  input: PrivacyTransitionGuardInput,
): boolean {
  if (!input.selectedId || input.detailId !== input.selectedId) return false;
  if (input.isDetailError || input.isDetailFetching) return false;
  return input.availableTransitions.includes(input.nextStatus);
}
