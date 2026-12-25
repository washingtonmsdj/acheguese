/**
 * Estados honestos da busca de endereço e do recorte de resultados do Nearby.
 *
 * Geocoding tem três desfechos distintos e a UI não pode fundi-los:
 * - sucesso com resultado  -> referência definida, sem aviso;
 * - sucesso sem resultado  -> endereço não encontrado (revisar o texto);
 * - erro (rede/provedor)   -> falha de busca, NÃO é "não encontrado".
 * Antes, o erro era rotulado "Endereço não encontrado" e o não-encontrado
 * de verdade não mostrava aviso algum (silêncio).
 */

export interface NearbyAddressFeedback {
  kind: "error" | "not-found";
  message: string;
}

export function resolveNearbyAddressFeedback(input: {
  /** Houve uma submissão de endereço (addressRequest não vazio). */
  hasRequest: boolean;
  /** O texto atual ainda corresponde ao endereço submetido. */
  inputMatchesRequest: boolean;
  isFetching: boolean;
  isError: boolean;
  isSuccess: boolean;
  /** true quando o geocoding devolveu um endereço. */
  hasResult: boolean;
}): NearbyAddressFeedback | null {
  if (!input.hasRequest || !input.inputMatchesRequest || input.isFetching) {
    return null;
  }
  if (input.isError) {
    return {
      kind: "error",
      message:
        "Não foi possível buscar o endereço agora. Verifique a conexão e tente novamente.",
    };
  }
  if (input.isSuccess && !input.hasResult) {
    return {
      kind: "not-found",
      message: "Endereço não encontrado. Revise e tente novamente.",
    };
  }
  return null;
}

/**
 * Aviso de truncamento do recorte exibido: a grade mostra só os primeiros
 * NEARBY_VISIBLE_RESULTS_LIMIT e a consulta em si tem teto
 * (NEARBY_QUERY_LIMIT). Sem aviso, "8 resultados na tela" e "100 no
 * cabeçalho" parecem a lista completa.
 */
export function resolveNearbyTruncationNotice(input: {
  visibleCount: number;
  filteredCount: number;
  /** Total devolvido pela consulta, antes dos filtros locais. */
  queriedCount: number;
  queryLimit: number;
}): string | null {
  const parts: string[] = [];
  if (input.visibleCount < input.filteredCount) {
    parts.push(
      `Mostrando ${input.visibleCount} de ${input.filteredCount} resultados neste recorte.`,
    );
  }
  if (input.queriedCount >= input.queryLimit) {
    parts.push(
      `A busca atingiu o limite de ${input.queryLimit} empresas; reduza o raio ou refine a busca para ver outras opções.`,
    );
  }
  return parts.length ? parts.join(" ") : null;
}
