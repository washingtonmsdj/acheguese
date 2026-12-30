// Onda 304A: erro de leitura nunca vira "nenhuma reivindicacao".
// Com lista ja confirmada na tela, erro de refetch e stale (banner
// sobre a lista), nao tela de erro que apaga o que foi provado.
export type ClaimsListState = "loading" | "error" | "empty" | "list";

export function resolveClaimsListState(input: {
  loading: boolean;
  loadError: boolean;
  count: number;
}): ClaimsListState {
  if (input.loading) return "loading";
  if (input.loadError && input.count === 0) return "error";
  return input.count === 0 ? "empty" : "list";
}
