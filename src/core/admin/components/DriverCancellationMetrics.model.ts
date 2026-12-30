/**
 * Modelo puro do painel de cancelamentos (Admin Motoristas > Cancelamentos).
 *
 * SSOT dos percentuais sao os contadores (canceladas/atribuidas); a taxa
 * recebida so confere. Sem denominador nao existe taxa: nunca 0% inventado.
 * Linha de moderacao ausente = leitura incompleta (o servico de moderacao
 * devolve Map vazio em erro), nunca "nenhum suspenso".
 */

export interface DriverCancellationInputRow {
  id: string;
  name: string;
  avatar_url?: string;
  assignedRideCount: number;
  driverCancelledRideCount: number;
  driverCancellationRate: number;
  suspensionCount: number;
  moderation?: {
    is_suspended?: boolean | null;
    suspended_until?: string | null;
    suspension_reason?: string | null;
  };
}

export interface DriverCancellationResolvedRow extends DriverCancellationInputRow {
  /** Taxa derivada dos contadores; null sem corridas atribuidas. */
  cancellationRate: number | null;
  isSuspended: boolean;
  /** Data de expiracao valida; null quando ausente ou invalida. */
  suspendedUntil: Date | null;
  suspendedUntilInvalid: boolean;
}

export type DriverCancellationState =
  | { status: "empty" }
  | { status: "invalid"; reason: string }
  | {
      status: "ready";
      drivers: DriverCancellationResolvedRow[];
      suspendedDrivers: DriverCancellationResolvedRow[];
      totalAssignedRides: number;
      totalDriverCancellations: number;
      /** null sem denominador (nenhuma corrida atribuida). */
      overallCancellationRate: number | null;
      totalSuspensionEvents: number;
    };

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

export function resolveDriverCancellationState(
  rows: readonly DriverCancellationInputRow[],
): DriverCancellationState {
  if (rows.length === 0) return { status: "empty" };

  const seenIds = new Set<string>();
  const drivers: DriverCancellationResolvedRow[] = [];

  for (const row of rows) {
    if (typeof row.id !== "string" || row.id.trim() === "") {
      return { status: "invalid", reason: "Motorista sem identificador na leitura." };
    }
    if (seenIds.has(row.id)) {
      return { status: "invalid", reason: "Motorista duplicado na leitura de cancelamentos." };
    }
    seenIds.add(row.id);

    if (typeof row.name !== "string" || row.name.trim() === "") {
      return { status: "invalid", reason: "Motorista sem nome na leitura de cancelamentos." };
    }
    if (
      !isCount(row.assignedRideCount) ||
      !isCount(row.driverCancelledRideCount) ||
      !isCount(row.suspensionCount)
    ) {
      return { status: "invalid", reason: "Contador de cancelamentos impossivel na leitura." };
    }
    if (row.driverCancelledRideCount > row.assignedRideCount) {
      return {
        status: "invalid",
        reason: "Cancelamentos do motorista acima das corridas atribuidas.",
      };
    }
    if (!Number.isFinite(row.driverCancellationRate)) {
      return { status: "invalid", reason: "Taxa de cancelamento nao numerica na leitura." };
    }

    const cancellationRate =
      row.assignedRideCount > 0
        ? (row.driverCancelledRideCount / row.assignedRideCount) * 100
        : null;
    const expectedSuppliedRate = cancellationRate ?? 0;
    if (Math.abs(row.driverCancellationRate - expectedSuppliedRate) > 0.001) {
      return {
        status: "invalid",
        reason: "Taxa de cancelamento divergente dos contadores.",
      };
    }

    if (!row.moderation) {
      return {
        status: "invalid",
        reason:
          "Estado de moderacao nao retornou para todos os motoristas; suspensos nao podem ser afirmados.",
      };
    }

    const rawUntil = row.moderation.suspended_until ?? null;
    const parsedUntil = rawUntil ? new Date(rawUntil) : null;
    const suspendedUntilInvalid =
      parsedUntil !== null && Number.isNaN(parsedUntil.getTime());

    drivers.push({
      ...row,
      cancellationRate,
      isSuspended: row.moderation.is_suspended === true,
      suspendedUntil: suspendedUntilInvalid ? null : parsedUntil,
      suspendedUntilInvalid,
    });
  }

  drivers.sort((left, right) => {
    const leftRate = left.cancellationRate ?? -1;
    const rightRate = right.cancellationRate ?? -1;
    return (
      rightRate - leftRate ||
      right.driverCancelledRideCount - left.driverCancelledRideCount ||
      left.name.localeCompare(right.name)
    );
  });

  const totalAssignedRides = drivers.reduce(
    (sum, driver) => sum + driver.assignedRideCount,
    0,
  );
  const totalDriverCancellations = drivers.reduce(
    (sum, driver) => sum + driver.driverCancelledRideCount,
    0,
  );

  return {
    status: "ready",
    drivers,
    suspendedDrivers: drivers.filter((driver) => driver.isSuspended),
    totalAssignedRides,
    totalDriverCancellations,
    overallCancellationRate:
      totalAssignedRides > 0
        ? (totalDriverCancellations / totalAssignedRides) * 100
        : null,
    totalSuspensionEvents: drivers.reduce(
      (sum, driver) => sum + driver.suspensionCount,
      0,
    ),
  };
}

export function formatCancellationRate(rate: number | null): string {
  return rate === null ? "N/A" : `${rate.toFixed(1)}%`;
}
