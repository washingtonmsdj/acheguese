export type NearbyResultsState =
  | "awaiting-location"
  | "loading"
  | "error"
  | "empty"
  | "results";

/**
 * Erro não é vazio: falha de carga sem resultado exibível é
 * `error` (com retry), nunca "nenhum resultado". Com resultados
 * já exibíveis, eles permanecem e o erro vira só o banner.
 */
export function resolveNearbyResultsState(input: {
  hasReference: boolean;
  isLoading: boolean;
  isError: boolean;
  visibleCount: number;
}): NearbyResultsState {
  if (!input.hasReference) return "awaiting-location";
  if (input.visibleCount > 0) return "results";
  if (input.isError) return "error";
  if (input.isLoading) return "loading";
  return "empty";
}
