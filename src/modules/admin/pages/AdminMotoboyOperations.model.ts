/**
 * Modelo puro do painel AdminMotoboyOperations (onda 313A).
 *
 * Regras de honestidade:
 * - taxa sem denominador (total 0) é `null`, nunca 0% inventado;
 * - estados fora dos baldes conhecidos caem em `other`, para a soma dos
 *   baldes fechar com o total em vez de sumir em silêncio;
 * - `delivered` conta como concluída (entregue com sucesso) e
 *   `driver_arriving` como em andamento;
 * - a fila é limitada: quem chama pede `limit + 1` linhas e usa
 *   `splitDeliveriesPage` para saber se houve truncamento.
 */

export const DELIVERIES_PAGE_LIMIT = 200;

export interface OperationalStats {
  total: number;
  pending: number;
  active: number;
  completed: number;
  failed: number;
  cancelled: number;
  other: number;
  failureRate: number | null;
}

const PENDING = new Set(["searching_driver", "driver_assigned"]);
const ACTIVE = new Set([
  "driver_accepted",
  "driver_arriving",
  "pickup_confirmed",
  "in_delivery",
]);
const COMPLETED = new Set(["delivered", "completed"]);
const FAILED = new Set(["failed_delivery"]);
const CANCELLED = new Set(["cancelled_by_passenger", "cancelled_by_driver"]);

export function computeOperationalStats(
  rows: readonly { status: string }[],
): OperationalStats {
  const stats: OperationalStats = {
    total: rows.length,
    pending: 0,
    active: 0,
    completed: 0,
    failed: 0,
    cancelled: 0,
    other: 0,
    failureRate: null,
  };
  for (const row of rows) {
    if (PENDING.has(row.status)) stats.pending += 1;
    else if (ACTIVE.has(row.status)) stats.active += 1;
    else if (COMPLETED.has(row.status)) stats.completed += 1;
    else if (FAILED.has(row.status)) stats.failed += 1;
    else if (CANCELLED.has(row.status)) stats.cancelled += 1;
    else stats.other += 1;
  }
  stats.failureRate =
    stats.total > 0 ? Math.round((stats.failed / stats.total) * 100) : null;
  return stats;
}

export function splitDeliveriesPage<T>(
  rows: readonly T[],
  limit: number = DELIVERIES_PAGE_LIMIT,
): { visible: T[]; truncated: boolean } {
  return {
    visible: rows.slice(0, limit),
    truncated: rows.length > limit,
  };
}

/** Minutos desde a criação; `null` para data inválida (nunca NaN). */
export function slaMinutes(
  createdAt: string,
  now: number = Date.now(),
): number | null {
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created)) return null;
  return Math.floor((now - created) / 60000);
}
