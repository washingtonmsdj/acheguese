/**
 * Juiz único do limite de página das caixas de mensagens (onda 291B).
 *
 * Os três provedores de inbox (Business, Community e Classified) montavam
 * o limite com `Math.min(Math.max(limit ?? padrao, 1), 50)`. O `??` não
 * pega `NaN`: ele atravessava o clamp inteiro e chegava ao `p_limit` do
 * RPC — e ao `slice(0, NaN)` da página, que apaga a lista exibida.
 * Fração idem: seguia crua para o servidor e desalinhava o cursor
 * (`hasNextPage` comparando com limite fracionário).
 *
 * Regra: só número finito conta; fração trunca; o resultado é forçado
 * para a faixa [1, 50] que os provedores já declaravam; ausente ou
 * não-finito volta para o padrão declarado pelo chamador (30 na inbox,
 * 50 na página de mensagens). Nenhum número novo.
 */

export const MESSAGING_PAGE_LIMIT_MAX = 50;

export function normalizeMessagingPageLimit(
  value: unknown,
  defaultLimit: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return defaultLimit;
  }
  return Math.min(
    Math.max(Math.trunc(value), 1),
    MESSAGING_PAGE_LIMIT_MAX,
  );
}
