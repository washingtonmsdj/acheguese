/**
 * Shape canônico de horário de funcionamento — porta única do escritor.
 *
 * SSOT: schema de empresa (`businessSchemas`), escritor irmão do broker
 * (`business.mutations`) e `BusinessHoursService` validam pela MESMA porta.
 * Antes cada um tinha a sua: o schema aceitava `25:99` (`\d{2}:\d{2}`), o
 * broker descartava dia desconhecido em silêncio (ex.: "terça" sumia) e
 * inventava `00:00` para dia aberto sem horário, e o service (onda 19)
 * tinha a validação correta mas privada.
 *
 * Regras (sem semântica nova de "aberto agora" — fuso/overnight SQL = D2):
 * - `HH:MM` estrito de relógio; aceita e normaliza `HH:MM:SS` com segundos
 *   `:00`, que é o que a coluna TIME devolve.
 * - Abre == fecha só em dia fechado; aberto é erro de escrita (editor idem),
 *   24h exige marcação explícita futura. Overnight (fecha < abre) é legítimo.
 * - Dia fechado sem horários grava o placeholder canônico `00:00/00:00`
 *   (o mesmo do editor); com um horário só ou horário inválido é erro —
 *   nada é inventado nem descartado em silêncio.
 * - Chaves do registro espelham `WEEK_DAYS` (core/business/constants,
 *   SSOT de dias/labels); caixa e acento são leniência de entrada
 *   ("Terça" = terca), duplicado após normalização é erro.
 */

export const BUSINESS_HOURS_DAY_KEYS = [
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
  "domingo",
] as const;

const DAY_INDEX: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  terca: 2,
  quarta: 3,
  quinta: 4,
  sexta: 5,
  sabado: 6,
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:00)?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeBusinessTime(value: unknown): string | null {
  return typeof value === "string" && TIME_PATTERN.test(value)
    ? value.slice(0, 5)
    : null;
}

export function isRealCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

export type BusinessDayHoursRow = {
  // Index signature: a linha vai direto p/ o payload do broker
  // (Array<Record<string, unknown>> no ProfileRpcService).
  [key: string]: unknown;
  day_of_week: number;
  opens_at: string;
  closes_at: string;
  is_closed: boolean;
};

export function validateBusinessDayHours(input: {
  day_of_week: number;
  opens_at: string;
  closes_at: string;
  is_closed?: boolean;
}): { opens_at: string; closes_at: string } | { error: string } {
  if (
    !Number.isInteger(input.day_of_week) ||
    input.day_of_week < 0 ||
    input.day_of_week > 6
  ) {
    return { error: "Invalid day_of_week: expected integer 0-6" };
  }
  const opens = normalizeBusinessTime(input.opens_at);
  const closes = normalizeBusinessTime(input.closes_at);
  if (!opens || !closes) {
    return { error: "Invalid opening hours: expected HH:MM" };
  }
  if (!input.is_closed && opens === closes) {
    return {
      error:
        "Invalid opening hours: opens_at equals closes_at for an open day",
    };
  }
  return { opens_at: opens, closes_at: closes };
}

function canonicalDayKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Converte o registro `horario_funcionamento` (por nome do dia) nas linhas
 * do broker. Qualquer dia/horário fora do canônico é erro nomeado — nunca
 * descarte silencioso nem horário inventado.
 */
export function businessHoursRecordToRows(
  hours: unknown,
): { rows: BusinessDayHoursRow[] } | { error: string } {
  if (!hours || typeof hours !== "object" || Array.isArray(hours)) {
    return { error: "Horario de funcionamento invalido: esperado objeto por dia da semana" };
  }

  const rows: BusinessDayHoursRow[] = [];
  const seen = new Set<number>();

  for (const [rawDay, rawValue] of Object.entries(hours)) {
    const day = canonicalDayKey(rawDay);
    const dayOfWeek = DAY_INDEX[day];
    if (dayOfWeek === undefined) {
      return { error: `Horario de funcionamento invalido: dia desconhecido "${rawDay}"` };
    }
    if (seen.has(dayOfWeek)) {
      return { error: `Horario de funcionamento invalido: dia duplicado "${rawDay}"` };
    }
    seen.add(dayOfWeek);

    if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) {
      return { error: `Horario de funcionamento invalido: "${rawDay}" esperado objeto` };
    }
    const value = rawValue as {
      open?: unknown;
      close?: unknown;
      closed?: unknown;
    };
    if (value.closed !== undefined && typeof value.closed !== "boolean") {
      return { error: `Horario de funcionamento invalido: "${rawDay}.closed" esperado booleano` };
    }
    const isClosed = value.closed === true;
    const hasOpen = value.open !== undefined && value.open !== null && value.open !== "";
    const hasClose = value.close !== undefined && value.close !== null && value.close !== "";

    if (isClosed && !hasOpen && !hasClose) {
      rows.push({ day_of_week: dayOfWeek, opens_at: "00:00", closes_at: "00:00", is_closed: true });
      continue;
    }
    if (!hasOpen || !hasClose) {
      return {
        error: `Horario de funcionamento invalido: "${rawDay}" precisa de abertura e fechamento`,
      };
    }
    const validated = validateBusinessDayHours({
      day_of_week: dayOfWeek,
      opens_at: value.open as string,
      closes_at: value.close as string,
      is_closed: isClosed,
    });
    if ("error" in validated) {
      return { error: `Horario de funcionamento invalido: "${rawDay}" ${validated.error}` };
    }
    rows.push({
      day_of_week: dayOfWeek,
      opens_at: validated.opens_at,
      closes_at: validated.closes_at,
      is_closed: isClosed,
    });
  }

  return { rows };
}
