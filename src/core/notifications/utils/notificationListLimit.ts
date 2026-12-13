/**
 * Juiz único do limite de listagem de notificações (onda 10).
 *
 * O contrato já era declarado nas duas fronteiras que leem a lista —
 * `NotificationService.getUserNotifications` e o `listLimit` do
 * `useUnifiedNotifications`: padrão 30, faixa [1, 100]. Mas as duas
 * montavam o valor com `Math.min(Math.max(limit ?? 30, 1), 100)`, e o
 * `??` não pega `NaN`: `NaN` atravessava o clamp inteiro e chegava ao
 * `.limit(NaN)` do PostgREST (e ao `slice(0, NaN)` do hook, que apaga a
 * lista). Fração idem — seguia crua pro servidor.
 *
 * Regra: só número finito conta; fração trunca; o resultado é forçado
 * pra faixa [1, 100]; ausente, não-número ou não-finito volta pro
 * padrão declarado (30). Nenhum número novo: padrão e teto são os que
 * as duas fronteiras já declaravam.
 */

export const NOTIFICATION_LIST_LIMIT_DEFAULT = 30;
export const NOTIFICATION_LIST_LIMIT_MAX = 100;

export function normalizeNotificationListLimit(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return NOTIFICATION_LIST_LIMIT_DEFAULT;
  }
  return Math.min(
    Math.max(Math.trunc(value), 1),
    NOTIFICATION_LIST_LIMIT_MAX,
  );
}
