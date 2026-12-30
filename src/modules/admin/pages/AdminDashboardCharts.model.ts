import type { ActivityData } from "@/core/admin/services/AdminStatsService";

/**
 * Contrato honesto dos gráficos do dashboard admin.
 *
 * A série de atividade é de baldes diários consecutivos (SSOT:
 * AdminStatsService.getActivity). Série vazia NÃO é "zero atividade" —
 * é ausência de leitura, e o painel precisa dizer isso em vez de
 * desenhar eixos em branco. Série malformada (data impossível,
 * contagem negativa/fracionária/NaN, dia duplicado ou buraco entre
 * dias) também não pode virar gráfico: o recharts plotaria o número
 * impossível como medição e ligaria o buraco com uma reta inventada.
 */
export type ActivityChartState =
  | { status: "empty" }
  | { status: "invalid"; reason: string }
  | { status: "ready"; data: ActivityData[] };

const COUNT_FIELDS = [
  "posts",
  "users",
  "businesses",
  "eventos",
  "classificados",
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Epoch UTC do dia `YYYY-MM-DD` real, ou null se a data não existe. */
function parseDay(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match;
  const epoch = Date.UTC(Number(year), Number(month) - 1, Number(day));
  const roundTrip = new Date(epoch);
  if (
    roundTrip.getUTCFullYear() !== Number(year) ||
    roundTrip.getUTCMonth() !== Number(month) - 1 ||
    roundTrip.getUTCDate() !== Number(day)
  ) {
    return null;
  }
  return epoch;
}

/** `YYYY-MM-DD` → `DD/MM`; data fora do formato nunca vira "undefined/undefined". */
export function formatActivityDay(date: string): string {
  if (parseDay(date) === null) return "—";
  const [, month, day] = date.split("-");
  return `${day}/${month}`;
}

export function resolveActivityChartState(
  activity: readonly ActivityData[] | null | undefined,
): ActivityChartState {
  if (!Array.isArray(activity)) {
    return { status: "invalid", reason: "A série de atividade não foi recebida." };
  }
  if (activity.length === 0) {
    return { status: "empty" };
  }

  const seen = new Set<string>();
  for (const entry of activity) {
    if (!entry || parseDay(entry.date) === null) {
      return {
        status: "invalid",
        reason: "A série de atividade contém um dia inválido.",
      };
    }
    if (seen.has(entry.date)) {
      return {
        status: "invalid",
        reason: "A série de atividade contém um dia duplicado.",
      };
    }
    seen.add(entry.date);
    for (const field of COUNT_FIELDS) {
      const value = entry[field];
      if (!Number.isInteger(value) || value < 0) {
        return {
          status: "invalid",
          reason: "A série de atividade contém uma contagem inválida.",
        };
      }
    }
  }

  const data = [...activity].sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < data.length; i++) {
    const gap = parseDay(data[i].date)! - parseDay(data[i - 1].date)!;
    if (gap !== DAY_MS) {
      return {
        status: "invalid",
        reason: "A série de atividade tem dias faltando no período.",
      };
    }
  }

  return { status: "ready", data };
}
