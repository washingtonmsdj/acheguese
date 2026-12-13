/**
 * Quiet hours (horário silencioso) — fonte única para as edge functions
 * de push e e-mail.
 *
 * Regras:
 * - A janela pode atravessar a meia-noite (ex.: 22:00–07:00), que é o
 *   caso típico de uso. A parte depois da meia-noite pertence ao dia em
 *   que a janela começou: silêncio só na sexta cobre sábado 01:00, mas
 *   não sábado 23:00.
 * - O relógio é o do usuário, não o do servidor (edge roda em UTC).
 *   Sem coluna de fuso nas preferências, o padrão do produto é
 *   America/Sao_Paulo (território no Brasil).
 * - Dias ISO: 1 = segunda … 7 = domingo (mesma convenção da UI e do
 *   banco). `quiet_hours_days` nulo/ausente = todos os dias, igual à
 *   UI e à função SQL `is_in_quiet_hours`.
 * - Início e fim inclusivos, como no comportamento anterior e no SQL.
 * - Preferência ausente/inválida nunca bloqueia o envio.
 */

export interface QuietHoursPreferences {
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
  quiet_hours_days?: number[] | null;
}

export const DEFAULT_QUIET_HOURS_TIME_ZONE = "America/Sao_Paulo";

const ISO_DAY_BY_WEEKDAY: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function parseTimeToMinutes(value: string | null | undefined): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

function localClock(
  now: Date,
  timeZone: string,
): { minutes: number; isoDay: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const part = (type: string) =>
      parts.find((entry) => entry.type === type)?.value;
    const isoDay = ISO_DAY_BY_WEEKDAY[part("weekday") ?? ""];
    const hour = Number(part("hour"));
    const minute = Number(part("minute"));
    if (!isoDay || Number.isNaN(hour) || Number.isNaN(minute)) return null;
    return { minutes: (hour % 24) * 60 + minute, isoDay };
  } catch {
    return null;
  }
}

export function isInQuietHours(
  preferences: QuietHoursPreferences | null | undefined,
  now: Date = new Date(),
  timeZone: string = DEFAULT_QUIET_HOURS_TIME_ZONE,
): boolean {
  const start = parseTimeToMinutes(preferences?.quiet_hours_start);
  const end = parseTimeToMinutes(preferences?.quiet_hours_end);
  if (start === null || end === null) return false;

  const clock = localClock(now, timeZone);
  if (!clock) return false;

  const days = preferences?.quiet_hours_days;
  const quietDays =
    days === null || days === undefined ? null : new Set(days);
  const isQuietDay = (isoDay: number) =>
    quietDays === null || quietDays.has(isoDay);

  if (start <= end) {
    // Janela no mesmo dia (inclui início == fim: só aquele minuto).
    return (
      isQuietDay(clock.isoDay) &&
      clock.minutes >= start &&
      clock.minutes <= end
    );
  }

  // Janela atravessa a meia-noite.
  if (clock.minutes >= start) {
    // Parte da noite: a janela começou hoje.
    return isQuietDay(clock.isoDay);
  }
  if (clock.minutes <= end) {
    // Parte da madrugada: a janela começou ontem.
    const yesterday = clock.isoDay === 1 ? 7 : clock.isoDay - 1;
    return isQuietDay(yesterday);
  }
  return false;
}

/**
 * Fim da janela atual de silêncio (instante em que pode enviar), ou null
 * se não está em quiet hours. Espelho exato de
 * private.quiet_hours_ends_at no SQL: fim inclusivo, então o envio
 * libera no minuto seguinte ao fim. É o valor que a fila grava em
 * available_at ao adiar — push/e-mail usam para informar retry.
 */
export function quietHoursEndsAt(
  preferences: QuietHoursPreferences | null | undefined,
  now: Date = new Date(),
  timeZone: string = DEFAULT_QUIET_HOURS_TIME_ZONE,
): Date | null {
  if (!isInQuietHours(preferences, now, timeZone)) return null;
  const end = parseTimeToMinutes(preferences?.quiet_hours_end);
  const clock = localClock(now, timeZone);
  if (end === null || !clock) return null;
  // Minutos até o fim inclusivo + 1. Na parte da noite (antes da
  // meia-noite) o fim é amanhã; na madrugada, hoje. A conta modular
  // cobre os dois, inclusive janela no mesmo dia.
  const waitMinutes = (end - clock.minutes + 1440) % 1440 + 1;
  const seconds = now.getUTCSeconds();
  return new Date(now.getTime() + waitMinutes * 60_000 - seconds * 1000);
}

export interface QuietHoursRetry {
  /** Segundos até poder enviar (Retry-After / retry_after). */
  retryAfterSeconds: number;
  /** Instante em que a janela libera (ISO 8601 UTC). */
  retryAt: string;
}

/**
 * Retry do quiet hours para a resposta HTTP das edge functions: sem
 * isso o chamador (fila/cliente) só recebia 403 seco e ou desistia ou
 * tentava de novo no escuro. Null fora da janela.
 */
export function quietHoursRetry(
  preferences: QuietHoursPreferences | null | undefined,
  now: Date = new Date(),
  timeZone: string = DEFAULT_QUIET_HOURS_TIME_ZONE,
): QuietHoursRetry | null {
  const endsAt = quietHoursEndsAt(preferences, now, timeZone);
  if (!endsAt) return null;
  return {
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((endsAt.getTime() - now.getTime()) / 1000),
    ),
    retryAt: endsAt.toISOString(),
  };
}

/**
 * Quem nunca espera o fim do silêncio: transacional (recibo, código,
 * pedido) e urgente. Mesma isenção da fila SQL; antes o e-mail isentava
 * transacional e o push não isentava nada.
 */
export function shouldDeferForQuietHours(
  category: string | null | undefined,
  priority: string | null | undefined,
): boolean {
  return category !== "transactional" && priority !== "urgent";
}
