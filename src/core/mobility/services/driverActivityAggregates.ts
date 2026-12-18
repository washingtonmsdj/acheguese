/**
 * Agregados puros das sessões de corrida concluídas do motorista
 * (onda 23 — DriverActivityStatsService).
 *
 * Antes a agregação vivia inline no serviço com dois defeitos:
 * 1. `completedRideCount` contava só corridas com duração > 0 min —
 *    uma corrida concluída de menos de 1 minuto (ou com completed_at
 *    igual/anterior ao started_at por dado sujo) sumia da contagem
 *    exibida como "N corridas concluídas" e inflava a média.
 * 2. Total/semana/mês eram calculados sobre a mesma lista, mas a
 *    contagem usava outro critério — os números não fechavam entre si.
 *
 * Regra única aqui: sessão conta quando started_at e completed_at
 * existem e parseiam; a duração é floor em minutos, nunca negativa
 * (dado invertido conta a corrida com 0 min, não apaga a corrida).
 * Janelas (hoje/semana/mês) somam pela data de conclusão, mesmo
 * critério do total.
 */
export interface CompletedRideSession {
  started_at: string | null;
  completed_at: string | null;
}

export interface DriverRideSessionAggregates {
  completedRideMinutesTotal: number;
  completedRideCount: number;
  averageCompletedRideMinutes: number;
  completedRideMinutesToday: number;
  completedRideMinutesThisWeek: number;
  completedRideMinutesThisMonth: number;
}

function parseValidDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface CompletedRideSessionPage {
  sessions: CompletedRideSession[];
  /** Linhas da página crua, antes do filtro — é ela que pagina. */
  rawRowCount: number;
}

function resolveSessionDate(value: unknown): string | null {
  // Só string que parseia nasce; número/booleano/objeto viram ausência
  // em vez de sessão epoch via new Date(number) (onda48).
  return typeof value === "string" && parseValidDate(value) ? value : null;
}

/**
 * Barreira de forma da página de sessões (onda48): o serviço adotava
 * `(data ?? []) as RideSession[]` e o agregador assumia linha-objeto
 * com string|null — linha nula derrubava o card inteiro com TypeError
 * e data numérica nascia sessão. Aqui a forma é provada campo a campo
 * (fora da projeção started_at/completed_at não nasce); a regra de
 * contagem continua só em aggregateCompletedRideSessions. Linha
 * descartada não encerra a paginação: rawRowCount mede a página crua.
 */
export function resolveCompletedRideSessionPage(
  value: unknown,
): CompletedRideSessionPage {
  if (!Array.isArray(value)) return { sessions: [], rawRowCount: 0 };
  const sessions: CompletedRideSession[] = [];
  for (const row of value) {
    if (typeof row !== "object" || row === null || Array.isArray(row)) {
      continue;
    }
    const record = row as Record<string, unknown>;
    sessions.push({
      started_at: resolveSessionDate(record.started_at),
      completed_at: resolveSessionDate(record.completed_at),
    });
  }
  return { sessions, rawRowCount: value.length };
}

function startOfDay(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

export function aggregateCompletedRideSessions(
  rides: readonly CompletedRideSession[],
  now: Date = new Date(),
): DriverRideSessionAggregates {
  const todayStart = startOfDay(now);

  const weekStart = startOfDay(now);
  weekStart.setDate(now.getDate() - 6);

  const monthStart = startOfDay(now);
  monthStart.setDate(1);

  let total = 0;
  let count = 0;
  let today = 0;
  let week = 0;
  let month = 0;

  for (const ride of rides) {
    const startedAt = parseValidDate(ride.started_at);
    const completedAt = parseValidDate(ride.completed_at);
    if (!startedAt || !completedAt) continue;

    count += 1;
    const diffMs = completedAt.getTime() - startedAt.getTime();
    const minutes = diffMs > 0 ? Math.floor(diffMs / 60_000) : 0;
    total += minutes;
    if (completedAt >= todayStart) today += minutes;
    if (completedAt >= weekStart) week += minutes;
    if (completedAt >= monthStart) month += minutes;
  }

  return {
    completedRideMinutesTotal: total,
    completedRideCount: count,
    averageCompletedRideMinutes: count > 0 ? Math.round(total / count) : 0,
    completedRideMinutesToday: today,
    completedRideMinutesThisWeek: week,
    completedRideMinutesThisMonth: month,
  };
}
