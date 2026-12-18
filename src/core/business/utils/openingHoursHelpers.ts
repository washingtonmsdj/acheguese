/**
 * Opening Hours Helpers — SSOT da regra "aberto agora" no cliente.
 *
 * Regra única de fronteira/24h (onda 15, Gastronomia C). Toda superfície
 * (landing, busca, adaptador OpeningHoursService, vitrine de gastronomia,
 * listagem por categoria via resolveOpenNow — onda 20) consome esta
 * regra; nenhuma reimplementa comparação de horário:
 *
 * - Intervalo [abre, fecha] INCLUSIVO no minuto do fechamento: quem
 *   "fecha às 18:00" está aberto às 18:00 e fechado às 18:01 (granularidade
 *   de minuto; segundos não entram). Mesma fronteira da RPC SQL
 *   `is_business_open_now` (`<= closes_at`), para cliente e banco não
 *   divergirem no minuto da virada.
 * - Overnight (fecha < abre): aberto de `abre` até 23:59 no dia e de
 *   00:00 até `fecha` (inclusivo) na madrugada seguinte.
 * - 24h canônico é `00:00`–`23:59` (única codificação produzível pelo
 *   editor, que rejeita abre == fecha, e aberta em todos os minutos sob
 *   a fronteira inclusiva). `00:00`–`00:00` NÃO é 24h: é a codificação
 *   de dia fechado (com `closed: true`); sem a flag é dado inválido.
 * - abre == fecha (qualquer valor) e horário malformado são inválidos e
 *   falham fechados: nunca afirmam "aberto".
 * - Shape do produtor (onda 18): só o canônico que editor e broker g36
 *   já impõem — dia PT sem acento (`terca`/`sabado`, SSOT
 *   `constants/weekDays`), `open`/`close` estritos `HH:MM` zero-padded
 *   (mesmo regex do broker/editor; `9:0`, `09:`, `:30`, `09:00:99`,
 *   espaços e não-string são inválidos, não "quase horário") e `closed`
 *   booleano quando presente. Entrada fora disso é descartada na
 *   normalização: nunca abre, nunca derruba a superfície com exceção e
 *   nunca é anunciada como horário definido. Dia `closed: true` é
 *   preservado como fechado mesmo com faixa 00:00–00:00.
 *
 * Fora desta regra (autoridade D2/SQL, pós-#660): fuso do negócio,
 * exceções/feriados e a fonte tabelas × projeção JSON.
 */

import {
  indexToWeekDay,
  isValidWeekDay,
  WEEK_DAYS,
  type WeekDay,
} from '../constants/weekDays';
import type { BusinessHours } from '../types';

type DaySchedule = BusinessHours[string];

// Mesmo regex estrito do broker g36 e do editor
// (openingHoursPresentation): HH:MM zero-padded, 00:00–23:59.
const CANONICAL_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function getDayByIndex(dayIndex: number): WeekDay {
  const normalizedIndex = ((dayIndex % 7) + 7) % 7;
  return indexToWeekDay(normalizedIndex) ?? 'domingo';
}

function timeToMinutes(value: unknown): number | null {
  if (typeof value !== 'string' || !CANONICAL_TIME.test(value)) {
    return null;
  }
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

/**
 * Normaliza o shape recebido de qualquer produtor (JSON sombra do
 * broker, snapshot RPC, pacote gerado do território) para o canônico.
 * Fail-closed por entrada: dia não canônico (EN, com acento), schedule
 * não-objeto, `closed` não-booleano ou faixa inválida/igual sem
 * `closed: true` são descartados — não abrem, não lançam e não contam
 * como horário definido. `closed: true` é preservado (faixa
 * normalizada para 00:00–00:00, nunca exibida como abertura).
 */
function toScheduleMap(
  openingHours: BusinessHours | undefined,
): Map<WeekDay, DaySchedule> {
  const schedules = new Map<WeekDay, DaySchedule>();
  if (!openingHours || typeof openingHours !== 'object') {
    return schedules;
  }
  for (const [day, schedule] of Object.entries(openingHours)) {
    if (!isValidWeekDay(day)) continue;
    if (!schedule || typeof schedule !== 'object') continue;
    const { open, close, closed } = schedule as Record<string, unknown>;
    if (closed !== undefined && typeof closed !== 'boolean') continue;
    if (closed === true) {
      schedules.set(day, { open: '00:00', close: '00:00', closed: true });
      continue;
    }
    if (!isValidOpeningRange(open as string, close as string)) continue;
    schedules.set(day, {
      open: open as string,
      close: close as string,
      closed: false,
    });
  }
  return schedules;
}

/**
 * Normalização pública do shape do produtor: qualquer entrada
 * (snapshot RPC, JSON sombra, pacote gerado) vira `BusinessHours`
 * canônico ou `undefined` quando nada válido/fechado resta. É a
 * única porta de entrada de shape; parsers de superfície delegam
 * aqui em vez de reimplementar a validação.
 */
export function normalizeBusinessHours(
  value: unknown,
): BusinessHours | undefined {
  const schedules = toScheduleMap(value as BusinessHours | undefined);
  return schedules.size > 0 ? Object.fromEntries(schedules) : undefined;
}

/**
 * Uma faixa só é válida com abertura e fechamento diferentes e bem
 * formados. abre == fecha é inválido (inclusive 00:00–00:00, que é dia
 * fechado com `closed: true`, nunca 24h) — ver regra no topo do arquivo.
 */
export function isValidOpeningRange(open: string, close: string): boolean {
  const opensAt = timeToMinutes(open);
  const closesAt = timeToMinutes(close);
  return opensAt !== null && closesAt !== null && opensAt !== closesAt;
}

/**
 * Predicado canônico da regra SSOT: a faixa [open, close] está ativa no
 * minuto `minutes` (0–1439)? `startedPreviousDay` avalia a cauda overnight
 * de uma faixa que começou na véspera. Faixa inválida nunca está ativa.
 */
export function isOpeningRangeActiveAt(
  open: string,
  close: string,
  minutes: number,
  startedPreviousDay = false,
): boolean {
  const opensAt = timeToMinutes(open);
  const closesAt = timeToMinutes(close);
  if (opensAt === null || closesAt === null || opensAt === closesAt) {
    return false;
  }

  if (startedPreviousDay) {
    return closesAt < opensAt && minutes <= closesAt;
  }

  return closesAt > opensAt
    ? minutes >= opensAt && minutes <= closesAt
    : minutes >= opensAt;
}

function getCurrentMinutes(now: Date): number {
  return now.getHours() * 60 + now.getMinutes();
}

function getActiveSchedule(
  openingHours: BusinessHours | undefined,
  now = new Date(),
): DaySchedule | null {
  if (!openingHours) return null;

  const scheduleMap = toScheduleMap(openingHours);
  const currentMinutes = getCurrentMinutes(now);
  const currentDayIndex = now.getDay();
  const todaySchedule = scheduleMap.get(getDayByIndex(currentDayIndex));

  if (
    todaySchedule &&
    !todaySchedule.closed &&
    isOpeningRangeActiveAt(todaySchedule.open, todaySchedule.close, currentMinutes)
  ) {
    return todaySchedule;
  }

  const previousSchedule = scheduleMap.get(getDayByIndex(currentDayIndex - 1));
  if (
    previousSchedule &&
    !previousSchedule.closed &&
    isOpeningRangeActiveAt(
      previousSchedule.open,
      previousSchedule.close,
      currentMinutes,
      true,
    )
  ) {
    return previousSchedule;
  }

  return null;
}

/**
 * Obtém dia da semana atual
 */
export function getCurrentDayOfWeek(): WeekDay {
  const dayIndex = new Date().getDay();
  return getDayByIndex(dayIndex);
}

/**
 * Tri-estado "aberto agora" (onda 20): `true`/`false` só com horário
 * definido; `null` = desconhecido (ausente, vazio ou só shape
 * malformado/igual descartado na normalização) — superfície não afirma
 * "Fechado" nem mostra badge nesse caso. Semana declarada: havendo
 * alguma faixa/`closed: true` válida, dia ausente é fechado nele
 * (mesma semântica da projeção da vitrine, onda 16). Overnight vale na
 * noite do dia e na madrugada seguinte; fronteira/24h são a regra
 * única do topo do arquivo.
 */
export function resolveOpenNow(
  openingHours: BusinessHours | undefined | null,
  now = new Date(),
): boolean | null {
  if (!openingHours || toScheduleMap(openingHours).size === 0) {
    return null;
  }
  return getActiveSchedule(openingHours, now) !== null;
}

/**
 * Verifica se está aberto agora, incluindo expedientes que atravessam
 * meia-noite. Desconhecido conta como não-aberto aqui (filtro/busca);
 * quem exibe estado usa resolveOpenNow p/ não afirmar "Fechado".
 */
export function isOpenNow(
  openingHours: BusinessHours | undefined,
  now = new Date(),
): boolean {
  return resolveOpenNow(openingHours, now) === true;
}

/**
 * Obtém horário de hoje
 */
export function getTodaySchedule(openingHours: BusinessHours | undefined): {
  open: string;
  close: string;
  closed: boolean;
} | null {
  if (!openingHours) {
    return null;
  }

  const currentDay = getCurrentDayOfWeek();
  const scheduleMap = toScheduleMap(openingHours);
  const daySchedule = scheduleMap.get(currentDay);

  if (!daySchedule) {
    return null;
  }

  return {
    open: daySchedule.open,
    close: daySchedule.close,
    closed: daySchedule.closed || false,
  };
}

/**
 * Formata horário para exibição
 */
export function formatSchedule(schedule: { open: string; close: string }): string {
  return `${schedule.open} - ${schedule.close}`;
}

/**
 * Obtém status de abertura
 */
export type OpeningState = 'open' | 'closed' | 'unknown';

export function getOpeningStatus(openingHours: BusinessHours | undefined): {
<<<<<<< ours
  // Tri-estado (onda 22): null = horario nao informado (mesma semantica
  // de resolveOpenNow); false so com semana declarada.
  isOpen: boolean | null;
=======
  isOpen: boolean;
  state: OpeningState;
>>>>>>> theirs
  message: string;
  nextChange?: string;
} {
  if (!openingHours) {
    return {
<<<<<<< ours
      isOpen: null,
=======
      isOpen: false,
      state: 'unknown',
>>>>>>> theirs
      message: 'Horário não informado',
    };
  }

  const activeSchedule = getActiveSchedule(openingHours);
  if (activeSchedule) {
    return {
      isOpen: true,
      state: 'open',
      message: 'Aberto agora',
      // 24h canonico nao "fecha as 23:59": a faixa cobre o dia inteiro.
      nextChange:
        activeSchedule.open === '00:00' && activeSchedule.close === '23:59'
          ? 'Aberto 24 horas'
          : `Fecha às ${activeSchedule.close}`,
    };
  }

  const todaySchedule = getTodaySchedule(openingHours);
  if (!todaySchedule) {
    // Semana declarada (alguma faixa/closed valida) e dia ausente =
    // fechado nele, mesma semantica de resolveOpenNow (onda 20/21);
    // "nao informado" so quando nada valido resta.
    if (toScheduleMap(openingHours).size === 0) {
      return {
        isOpen: null,
        message: 'Horário não informado',
      };
    }
    return {
      isOpen: false,
<<<<<<< ours
      message: 'Fechado hoje',
      nextChange: getNextOpeningTime(openingHours) ?? undefined,
=======
      state: 'unknown',
      message: 'Horário não informado',
>>>>>>> theirs
    };
  }

  if (todaySchedule.closed) {
    return {
      isOpen: false,
      state: 'closed',
      message: 'Fechado hoje',
      nextChange: getNextOpeningTime(openingHours) ?? undefined,
    };
  }

  // Horário de hoje ilegível não prova fechamento: desconhecido, nunca
  // "Fechado agora" inventado a partir de dado corrompido.
  if (
    timeToMinutes(todaySchedule.open) === null ||
    timeToMinutes(todaySchedule.close) === null
  ) {
    return {
      isOpen: false,
      state: 'unknown',
      message: 'Horário não informado',
    };
  }

  return {
    isOpen: false,
    state: 'closed',
    message: 'Fechado agora',
    nextChange: getNextOpeningTime(openingHours) ?? undefined,
  };
}

/**
 * Verifica se está fechado hoje
 */
export function isClosedToday(openingHours: BusinessHours | undefined): boolean {
  if (!openingHours) {
    return true;
  }

  const todaySchedule = getTodaySchedule(openingHours);
  return !todaySchedule || todaySchedule.closed;
}

/**
 * Obtém próximo horário de abertura sem anunciar novamente um horário de hoje
 * que já ficou no passado.
 */
export function getNextOpeningTime(openingHours: BusinessHours | undefined): string | null {
  if (!openingHours) {
    return null;
  }

  const now = new Date();
  const currentDayIndex = now.getDay();
  const currentMinutes = getCurrentMinutes(now);
  const scheduleMap = toScheduleMap(openingHours);

  for (let offset = 0; offset < 7; offset++) {
    const dayIndex = (currentDayIndex + offset) % 7;
    const dayName = getDayByIndex(dayIndex);
    const daySchedule = scheduleMap.get(dayName);

<<<<<<< ours
    if (
      !daySchedule ||
      daySchedule.closed ||
      !isValidOpeningRange(daySchedule.open, daySchedule.close)
    ) {
      continue;
    }
=======
    if (!daySchedule || daySchedule.closed) continue;
    if (timeToMinutes(daySchedule.open) === null) continue;
>>>>>>> theirs

    if (offset === 0) {
      const opensAt = timeToMinutes(daySchedule.open);
      if (opensAt === null || currentMinutes >= opensAt) {
        continue;
      }
      return `Abre às ${daySchedule.open}`;
    }

    if (offset === 1) {
      return `Abre amanhã às ${daySchedule.open}`;
    }

    return `Abre ${dayName} às ${daySchedule.open}`;
  }

  return null;
}

/**
 * Verifica se tem horário de funcionamento definido
 */
export function hasOpeningHours(openingHours: BusinessHours | undefined): boolean {
  if (!openingHours) {
    return false;
  }

  return toScheduleMap(openingHours).size > 0;
}

/**
 * Obtém todos os dias com horário
 */
export function getScheduledDays(openingHours: BusinessHours | undefined): WeekDay[] {
  if (!openingHours) {
    return [];
  }

  const scheduleMap = toScheduleMap(openingHours);
  return WEEK_DAYS.filter((day) => {
    const schedule = scheduleMap.get(day);
    return schedule && !schedule.closed;
  });
}

/**
 * Verifica se funciona 24h hoje. Codificação canônica única: 00:00–23:59
 * (00:00–00:00 é dia fechado/inválido, nunca 24h — ver topo do arquivo).
 */
export function isOpen24Hours(openingHours: BusinessHours | undefined): boolean {
  if (!openingHours) {
    return false;
  }

  const todaySchedule = getTodaySchedule(openingHours);

  if (!todaySchedule || todaySchedule.closed) {
    return false;
  }

  return todaySchedule.open === '00:00' && todaySchedule.close === '23:59';
}

/**
 * Verifica se funciona todos os dias
 */
export function isOpenEveryDay(openingHours: BusinessHours | undefined): boolean {
  if (!openingHours) {
    return false;
  }

  const scheduleMap = toScheduleMap(openingHours);
  return WEEK_DAYS.every((day) => {
    const schedule = scheduleMap.get(day);
    return schedule && !schedule.closed;
  });
}

/**
 * Obtém resumo do horário de funcionamento
 */
export function getOpeningHoursSummary(openingHours: BusinessHours | undefined): string {
  if (!openingHours) {
    return 'Horário não informado';
  }

  if (isOpen24Hours(openingHours) && isOpenEveryDay(openingHours)) {
    return 'Aberto 24 horas';
  }

  if (isOpenEveryDay(openingHours)) {
    const todaySchedule = getTodaySchedule(openingHours);
    if (todaySchedule && !todaySchedule.closed) {
      return `Todos os dias ${formatSchedule(todaySchedule)}`;
    }
  }

  const scheduledDays = getScheduledDays(openingHours);

  if (scheduledDays.length === 0) {
    return 'Fechado';
  }

  if (scheduledDays.length === 1) {
    const day = scheduledDays[0];
    const schedule = toScheduleMap(openingHours).get(day);
    if (!schedule) {
      return 'Fechado';
    }
    return `${day}: ${formatSchedule(schedule)}`;
  }

  return `${scheduledDays.length} dias por semana`;
}
