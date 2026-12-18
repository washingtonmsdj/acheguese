import type {
  DailyData,
  MobilidadeStats,
  RideDistributionItem,
  TopDriverAnalytics,
} from "./AdminMobilityAnalytics.types";

/**
 * Modelo puro dos subcomponentes de Analytics Mobilidade (gráficos e
 * sidebar). Ausência de medição nunca vira zero/vazio confirmado e
 * número impossível nunca é plotado/exibido como medição: cada leitura
 * é classificada em `empty` (vazio confirmado), `invalid` (com motivo)
 * ou `ready` (validada, sem mutar a entrada).
 */

export type PanelState<T> =
  | { status: "empty" }
  | { status: "invalid"; reason: string }
  | { status: "ready"; data: T };

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

const isPositiveCount = (value: unknown): value is number =>
  isCount(value) && value > 0;

/** Dinheiro BRL concluído: finito, não-negativo e em centavos inteiros. */
export const isCompletedValue = (value: unknown): value is number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return false;
  }
  const cents = Math.round(value * 100);
  const tolerance = Math.max(1e-6, Math.abs(value) * 1e-9);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) <= tolerance;
};

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Epoch UTC do dia `YYYY-MM-DD` real, ou `null` se não for uma data. */
const parseDay = (value: unknown): number | null => {
  if (typeof value !== "string") return null;
  const match = DAY_PATTERN.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  const epoch = Date.UTC(Number(year), Number(month) - 1, Number(day));
  const parsed = new Date(epoch);
  const isRealDay =
    parsed.getUTCFullYear() === Number(year) &&
    parsed.getUTCMonth() === Number(month) - 1 &&
    parsed.getUTCDate() === Number(day);
  return isRealDay ? epoch : null;
};

/** Rótulo `dd/mm` de um dia válido; data inválida nunca vira "undefined/undefined". */
export function formatDayLabel(value: unknown): string {
  if (parseDay(value) === null) return "Data indisponível";
  const [, , month, day] = DAY_PATTERN.exec(value as string) ?? [];
  return `${day}/${month}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Série diária dos gráficos. O hook entrega baldes diários consecutivos
 * do período; dia duplicado ou faltando é medição incompleta, não uma
 * reta ligando os vizinhos.
 */
export function resolveDailyDataState(
  dailyData: readonly DailyData[] | null | undefined,
): PanelState<DailyData[]> {
  if (!dailyData || dailyData.length === 0) return { status: "empty" };

  const seen = new Set<string>();
  for (const entry of dailyData) {
    if (!entry || parseDay(entry.date) === null) {
      return { status: "invalid", reason: "A série diária contém uma data inválida." };
    }
    if (seen.has(entry.date)) {
      return { status: "invalid", reason: `O dia ${entry.date} aparece duplicado na série.` };
    }
    seen.add(entry.date);
    if (
      !isCount(entry.ridesCreated) ||
      !isCount(entry.completed) ||
      !isCount(entry.cancelled)
    ) {
      return {
        status: "invalid",
        reason: `O dia ${entry.date} contém uma contagem impossível.`,
      };
    }
    if (!isCompletedValue(entry.completedValue)) {
      return {
        status: "invalid",
        reason: `O dia ${entry.date} contém um valor concluído impossível.`,
      };
    }
    if (entry.completed === 0 && entry.completedValue > 0) {
      return {
        status: "invalid",
        reason: `O dia ${entry.date} tem valor concluído sem corrida concluída.`,
      };
    }
  }

  const sorted = [...dailyData].sort((a, b) => a.date.localeCompare(b.date));
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = parseDay(sorted[index - 1].date) ?? 0;
    const current = parseDay(sorted[index].date) ?? 0;
    if (current - previous !== DAY_MS) {
      return {
        status: "invalid",
        reason: `A série diária está incompleta entre ${sorted[index - 1].date} e ${sorted[index].date}.`,
      };
    }
  }

  return { status: "ready", data: sorted };
}

/**
 * Fatias da distribuição do lifecycle. A página só entrega fatias
 * positivas; lista vazia é "nenhuma corrida no período" confirmado e
 * fatia zerada/negativa/fracionária é medição impossível.
 */
export function resolveRideDistributionState(
  items: readonly RideDistributionItem[] | null | undefined,
): PanelState<RideDistributionItem[]> {
  if (!items || items.length === 0) return { status: "empty" };

  const seen = new Set<string>();
  for (const item of items) {
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    if (!name) {
      return { status: "invalid", reason: "A distribuição contém uma fatia sem nome." };
    }
    if (seen.has(name)) {
      return { status: "invalid", reason: `A fatia "${name}" aparece duplicada.` };
    }
    seen.add(name);
    if (!isPositiveCount(item.value)) {
      return {
        status: "invalid",
        reason: `A fatia "${name}" contém uma contagem impossível.`,
      };
    }
  }

  return { status: "ready", data: items.map((item) => ({ ...item, name: item.name.trim() })) };
}

/**
 * Ranking de motoristas por conclusões: ordenado por conclusões (e
 * valor, no empate) sem mutar a entrada; duplicado, contagem
 * não-positiva ou valor impossível invalidam o ranking inteiro.
 */
export function resolveTopDriversState(
  topDrivers: readonly TopDriverAnalytics[] | null | undefined,
): PanelState<TopDriverAnalytics[]> {
  if (!topDrivers || topDrivers.length === 0) return { status: "empty" };

  const seen = new Set<string>();
  for (const item of topDrivers) {
    const driverProfileId = typeof item?.driver?.id === "string" ? item.driver.id.trim() : "";
    if (!driverProfileId) {
      return { status: "invalid", reason: "O ranking contém um motorista sem identificação." };
    }
    if (seen.has(driverProfileId)) {
      return { status: "invalid", reason: "O ranking contém um motorista duplicado." };
    }
    seen.add(driverProfileId);
    if (!isPositiveCount(item.count)) {
      return {
        status: "invalid",
        reason: "O ranking contém uma contagem de conclusões impossível.",
      };
    }
    if (!isCompletedValue(item.completedValue)) {
      return {
        status: "invalid",
        reason: "O ranking contém um valor concluído impossível.",
      };
    }
  }

  const sorted = [...topDrivers].sort(
    (a, b) =>
      b.count - a.count ||
      b.completedValue - a.completedValue ||
      a.driver.id.localeCompare(b.driver.id),
  );
  return { status: "ready", data: sorted };
}

export interface DriverStatusCounts {
  verifiedDrivers: number;
  unverifiedDrivers: number;
  totalDrivers: number;
}

/** Verificados + não verificados precisam fechar com o total exibido. */
export function resolveDriverStatusState(
  stats: Pick<MobilidadeStats, "verifiedDrivers" | "unverifiedDrivers" | "totalDrivers"> | null | undefined,
): PanelState<DriverStatusCounts> {
  if (!stats) return { status: "empty" };

  const { verifiedDrivers, unverifiedDrivers, totalDrivers } = stats;
  if (!isCount(verifiedDrivers) || !isCount(unverifiedDrivers) || !isCount(totalDrivers)) {
    return {
      status: "invalid",
      reason: "A verificação de motoristas contém uma contagem impossível.",
    };
  }
  if (verifiedDrivers + unverifiedDrivers !== totalDrivers) {
    return {
      status: "invalid",
      reason: "Verificados e não verificados não fecham com o total de motoristas.",
    };
  }

  return {
    status: "ready",
    data: { verifiedDrivers, unverifiedDrivers, totalDrivers },
  };
}
