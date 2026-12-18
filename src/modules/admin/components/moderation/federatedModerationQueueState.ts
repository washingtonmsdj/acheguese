export type FederatedModerationQueueViewState =
  | "loading"
  | "error"
  | "empty"
  | "ready"
  | "stale";

/**
 * Erro de leitura nunca vira fila vazia nem apaga a lista ja provada:
 * sem dado provado e estado de erro; com dado provado a lista continua
 * visivel marcada como desatualizada. Vazio so com leitura provada.
 */
export function resolveFederatedModerationQueueState(input: {
  isLoading: boolean;
  isError: boolean;
  hasProvenData: boolean;
  itemCount: number;
}): FederatedModerationQueueViewState {
  if (input.isLoading && !input.hasProvenData) return "loading";
  if (input.isError && !input.hasProvenData) return "error";
  if (input.isError) return "stale";
  return input.itemCount === 0 ? "empty" : "ready";
}
