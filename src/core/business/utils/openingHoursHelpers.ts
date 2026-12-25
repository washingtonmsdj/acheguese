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

/** Linha da tabela `business_hours` (SSOT de horario da empresa). */
export interface BusinessHoursRow {
  day_of_week: number; // 0=domingo, 6=sabado
  opens_at: string; // TIME do Postgres: "HH:MM:SS"
  closes_at: string;
  is_closed: boolean | null;
}

// Parse manual (sem regex com quantificador aninhado): o gate
// lint:security reprova security/detect-unsafe-regex sem disable.
function normalizeTime(value: string): string | null {
  const parts = value.trim().split(":");
  if (parts.length !== 2 && parts.length !== 3) return null;
  const isTwoDigits = (part: string) =>
    part.length === 2 &&
    part.charCodeAt(0) >= 48 &&
    part.charCodeAt(0) <= 57 &&
    part.charCodeAt(1) >= 48 &&
    part.charCodeAt(1) <= 57;
  if (!parts.every(isTwoDigits)) return null;
  const [hours, minutes] = parts;
  if (Number(hours) > 23 || Number(minutes) > 59) return null;
  return `${hours}:${minutes}`;
}

/**
 * Ponte tabela -> contrato canonico: converte as linhas de
 * `business_hours` no mapa `horario_funcionamento` que todo o portal
 * consome. Linha invalida e descartada como ausencia declarada, nunca
 * vira horario fingido; sem nenhuma linha valida devolve `undefined`
 * (horario nao informado, nao "fechado").
 */
export function businessHoursRowsToSchedule(
  rows: readonly BusinessHoursRow[],
): BusinessHours | undefined {
  const schedule: BusinessHours = {};
  for (const row of rows) {
    if (!Number.isInteger(row.day_of_week) || row.day_of_week < 0 || row.day_of_week > 6) {
      continue;
    }
    const day = getDayByIndex(row.day_of_week);
    if (row.is_closed) {
      schedule[day] = { open: "00:00", close: "00:00", closed: true };
      continue;
    }
    const open = normalizeTime(row.opens_at ?? "");
    const close = normalizeTime(row.closes_at ?? "");
    if (!open || !close) continue;
    schedule[day] = { open, close, closed: false };
  }
  return Object.keys(schedule).length > 0 ? schedule : undefined;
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
  openingHours: BusinessHours | null | undefined,
): Map<WeekDay, DaySchedule> {
  const schedules = new Map<WeekDay, DaySchedule>();
  if (!openingHours || typeof openingHours !== 'object' || Array.isArray(openingHours)) {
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
  openingHours: BusinessHours | null | undefined,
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
  openingHours: BusinessHours | null | undefined,
  now = new Date(),
): boolean {
  return resolveOpenNow(openingHours, now) === true;
}

/**
 * Estado honesto de abertura (SSOT Gestor -> portal):
 * - `open`: expediente vigente agora (inclui virada de meia-noite);
 * - `closed`: horario informado e nenhum expediente vigente;
 * - `unknown`: sem horario valido informado — nao e "fechado".
 */
export type BusinessOpenState = 'open' | 'closed' | 'unknown';

export interface OpeningStatusDetail {
  state: BusinessOpenState;
  isOpen: boolean;
  message: string;
  nextChange?: {
    time: string;
    action: 'opens' | 'closes';
    /** Dias a partir de hoje (0 = hoje, 1 = amanha). */
    dayOffset: number;
  };
}

function hasKnownSchedule(openingHours: BusinessHours | null | undefined): boolean {
  for (const schedule of toScheduleMap(openingHours).values()) {
    if (schedule.closed === true) return true;
    if (
      timeToMinutes(schedule.open) !== null &&
      timeToMinutes(schedule.close) !== null &&
      schedule.open !== schedule.close
    ) {
      return true;
    }
  }
  return false;
}

function findNextOpening(
  openingHours: BusinessHours | null | undefined,
  now: Date,
): OpeningStatusDetail['nextChange'] {
  const scheduleMap = toScheduleMap(openingHours);
  const currentMinutes = getCurrentMinutes(now);
  // offset 7 cobre "so abre neste dia da semana" depois do expediente.
  for (let offset = 0; offset <= 7; offset++) {
    const dayName = getDayByIndex(now.getDay() + offset);
    const schedule = scheduleMap.get(dayName);
    if (!schedule || schedule.closed) continue;
    const opensAt = timeToMinutes(schedule.open);
    if (opensAt === null || timeToMinutes(schedule.close) === null) continue;
    if (schedule.open === schedule.close) continue;
    if (offset === 0 && currentMinutes >= opensAt) continue;
    return { time: schedule.open, action: 'opens', dayOffset: offset };
  }
  return undefined;
}

function nextOpeningMessage(
  now: Date,
  next: NonNullable<OpeningStatusDetail['nextChange']>,
): string {
  if (next.dayOffset === 0) return `Abre às ${next.time}`;
  if (next.dayOffset === 1) return `Abre amanhã às ${next.time}`;
  const dayName = getDayByIndex(now.getDay() + next.dayOffset);
  return `Abre ${dayName} às ${next.time}`;
}

/** Status estruturado unico consumido por card, detalhe, filtro e checkout. */
export function getOpeningStatusDetail(
  openingHours: BusinessHours | null | undefined,
  now = new Date(),
): OpeningStatusDetail {
  if (!hasKnownSchedule(openingHours)) {
    return { state: 'unknown', isOpen: false, message: 'Horário não informado' };
  }
  const active = getActiveSchedule(openingHours, now);
  if (active) {
    return {
      state: 'open',
      isOpen: true,
      message: 'Aberto agora',
      nextChange: { time: active.close, action: 'closes', dayOffset: 0 },
    };
  }
  const next = findNextOpening(openingHours, now);
  return {
    state: 'closed',
    isOpen: false,
    message: next ? nextOpeningMessage(now, next) : 'Fechado',
    nextChange: next,
  };
}

export function resolveBusinessOpenState(
  openingHours: BusinessHours | null | undefined,
  now = new Date(),
): BusinessOpenState {
  return getOpeningStatusDetail(openingHours, now).state;
}

/** Filtro "aberto agora" honesto: so expediente vigente passa. */
export function filterOpenNow<T>(
  items: readonly T[],
  getHours: (item: T) => BusinessHours | null | undefined,
  now = new Date(),
): T[] {
  return items.filter((item) => isOpenNow(getHours(item), now));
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
export type OpeningStatusKind = 'open' | 'closed' | 'unknown';

export function getOpeningStatus(openingHours: BusinessHours | undefined): {
  status: OpeningStatusKind;
  // Tri-estado (onda 22): null = horario nao informado (mesma semantica
  // de resolveOpenNow); false so com semana declarada.
  isOpen: boolean | null;
  message: string;
  nextChange?: string;
} {
  if (!openingHours) {
    return {
      status: 'unknown',
      isOpen: null,
      message: 'Horário não informado',
    };
  }

  const activeSchedule = getActiveSchedule(openingHours);
  if (activeSchedule) {
    return {
      status: 'open',
      isOpen: true,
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
        status: 'unknown',
        isOpen: null,
        message: 'Horário não informado',
      };
    }
    return {
      status: 'closed',
      isOpen: false,
      message: 'Fechado hoje',
      nextChange: getNextOpeningTime(openingHours) ?? undefined,
    };
  }

  if (todaySchedule.closed) {
    return {
      status: 'closed',
      isOpen: false,
      message: 'Fechado hoje',
      nextChange: getNextOpeningTime(openingHours) ?? undefined,
    };
  }

  return {
    status: 'closed',
    isOpen: false,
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
export function getNextOpeningTime(
  openingHours: BusinessHours | null | undefined,
  now = new Date(),
): string | null {
  const next = findNextOpening(openingHours, now);
  return next ? nextOpeningMessage(now, next) : null;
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
  if (!normalizeBusinessHours(openingHours)) {
    return 'Horário não informado';
  }

  if (isOpen24Hours(openingHours) && isOpenEveryDay(openingHours)) {
    return 'Aberto 24 horas';
  }

  if (isOpenEveryDay(openingHours)) {
    const todaySchedule = getTodaySchedule(openingHours);
    if (todaySchedule && todaySchedule.closed !== true && isValidOpeningRange(todaySchedule.open, todaySchedule.close)) {
      return `Todos os dias ${formatSchedule(todaySchedule)}`;
    }
  }

  const scheduledDays = getScheduledDays(openingHours);

  if (scheduledDays.length === 0) {
    return 'Fechado';
  }

  if (scheduledDays.length === 1) {
    const day = scheduledDays[0];
    const schedule = toScheduleMap(normalizeBusinessHours(openingHours)).get(day);
    if (!schedule) {
      return 'Fechado';
    }
    return `${day}: ${formatSchedule(schedule)}`;
  }

  return `${scheduledDays.length} dias por semana`;
}
