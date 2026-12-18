import type { AlertStatus } from "@/core/community/alerts/domain/types";

/**
 * Modelo puro dos filtros de moderação (issues/alertas comunitários).
 *
 * - Valor emitido pelo Select só vira filtro se for o sentinela "all"
 *   (limpar) ou um valor do contrato; fora do contrato é ignorado
 *   (fail-closed), nunca forçado por cast ao union do domínio.
 * - Busca só com espaços não é filtro ativo: o serviço sanitiza o termo
 *   para vazio e lê sem filtro, então a UI não pode afirmar filtro ativo.
 */

export const ALL_MODERATION_FILTER_VALUE = "all";

export function resolveModerationFilterValue(
  value: string,
  allowedValues: readonly string[],
): string | null {
  if (value === ALL_MODERATION_FILTER_VALUE) return "";
  return allowedValues.includes(value) ? value : null;
}

export function hasActiveModerationFilters(
  search: string,
  filterValues: readonly string[],
): boolean {
  return search.trim().length > 0 || filterValues.some((value) => value.length > 0);
}

/**
 * Status de alerta não tem labels no SSOT de config; o Record tipado pelo
 * domínio garante exaustividade em compilação se um status novo surgir.
 */
const ALERT_STATUS_FILTER_LABELS: Record<AlertStatus, string> = {
  ativo: "Ativo",
  encerrado: "Encerrado",
  expirado: "Expirado",
  removido: "Removido",
};

export const ALERT_STATUS_FILTER_OPTIONS: ReadonlyArray<{
  value: AlertStatus;
  label: string;
}> = (
  Object.entries(ALERT_STATUS_FILTER_LABELS) as Array<[AlertStatus, string]>
).map(([value, label]) => ({ value, label }));
