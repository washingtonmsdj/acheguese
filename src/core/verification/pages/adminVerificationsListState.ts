/**
 * Estado honesto das listas/stats de verificacoes admin (onda 283A).
 *
 * Antes: o hook descartava `error`/`refetch`, entao falha de leitura caia
 * no estado vazio ("Nenhuma verificacao pendente") e stats viravam 0 via
 * `stats?.pending || 0`; as abas contavam `length` de uma lista com teto
 * silencioso, apresentando amostra como total. Erro != vazio e teto
 * atingido precisa ser sinalizado, nunca escondido.
 */

export type VerificationTabKind = "loading" | "error" | "empty" | "list";

export interface VerificationTabState {
  kind: VerificationTabKind;
  /** Lista bateu no teto de leitura: pode haver itens nao exibidos. */
  capped: boolean;
  /** Quantos itens existem alem dos exibidos, quando o total e conhecido. */
  hiddenCount: number | null;
}

export function resolveVerificationTabState(input: {
  isLoading: boolean;
  isError: boolean;
  itemCount: number;
  /** Total real do status (stats); undefined quando stats nao carregou. */
  total: number | undefined;
  limit: number;
}): VerificationTabState {
  const { isLoading, isError, itemCount, total, limit } = input;

  if (isLoading) {
    return { kind: "loading", capped: false, hiddenCount: null };
  }
  // Erro nunca vira vazio, mesmo sem nenhum item em cache.
  if (isError && itemCount === 0) {
    return { kind: "error", capped: false, hiddenCount: null };
  }
  if (itemCount === 0) {
    return { kind: "empty", capped: false, hiddenCount: null };
  }

  const knownHidden =
    total !== undefined && total > itemCount ? total - itemCount : null;
  const capped = itemCount >= limit && (total === undefined || knownHidden !== null);

  return { kind: "list", capped, hiddenCount: knownHidden };
}

/**
 * Contador de card/aba: loading e erro nao sao zero.
 * Sem total conhecido, usa a amostra exibida marcando teto com "+".
 */
export function formatVerificationCount(input: {
  isLoading: boolean;
  isError: boolean;
  total: number | undefined;
  itemCount?: number;
  limit?: number;
}): string {
  const { isLoading, isError, total, itemCount, limit } = input;

  if (isLoading) return "…";
  if (isError) return "—";
  if (total !== undefined) {
    // Stats defasado nao pode esconder itens ja exibidos.
    return String(Math.max(total, itemCount ?? 0));
  }
  if (itemCount === undefined) return "—";
  if (limit !== undefined && itemCount >= limit) return `${itemCount}+`;
  return String(itemCount);
}
