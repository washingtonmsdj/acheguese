export type AdminVerificationsSectionState =
  | "loading"
  | "error"
  | "empty"
  | "stale"
  | "ready";

/** Erro de leitura nunca vira fila vazia: vazio só com leitura provada. */
export function resolveAdminVerificationsSectionState(input: {
  isLoading: boolean;
  isError: boolean;
  hasData: boolean;
  itemCount: number;
}): AdminVerificationsSectionState {
  if (input.isError) return input.hasData ? "stale" : "error";
  if (input.isLoading || !input.hasData) return "loading";
  return input.itemCount === 0 ? "empty" : "ready";
}

/** Próximo offset só quando o total provado indica que há mais itens. */
export function nextAdminVerificationsOffset(input: {
  loadedCount: number;
  total: number;
}): number | undefined {
  return input.loadedCount < input.total ? input.loadedCount : undefined;
}
