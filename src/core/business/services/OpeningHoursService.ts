/**
 * OpeningHoursService - adaptador de status de abertura (Gastronomia/Business)
 *
 * SSOT da regra "aberto agora" no cliente: `openingHoursHelpers`
 * (shape canonico de `business_data.opening_hours`, gravado pelo Gestor:
 * `{ segunda: { open, close, closed }, ... }`, com overnight da vespera).
 * Este servico NAO reimplementa a regra: normaliza o shape legado
 * `{ schedules: { monday: { open, close } } }` para o canonico e delega
 * a `getOpeningStatusDetail` (onda278: state open/closed/unknown).
 * Shape desconhecido/invalido => state `unknown`, `is_open: null`
 * (tri-estado: nunca afirma aberto nem fechado sem base).
 *
 * Fuso: string de timezone legada e aceita e NAO aplicada (o helper usa
 * o relogio do aparelho); `Date` e o instante de avaliacao (testes).
 */
import { isValidWeekDay } from '../constants/weekDays';
import type { BusinessHours } from '../types';
import {
  getOpeningStatusDetail,
  type BusinessOpenState,
} from '../utils/openingHoursHelpers';

export interface OpeningStatus {
  state: BusinessOpenState;
  is_open: boolean | null;
  status_text: string;
  next_change?: {
    time: string;
    action: 'opens' | 'closes';
    day_offset: number;
  };
}

interface LegacyDaySchedule {
  open: string;
  close: string;
  closed?: boolean;
}

export interface LegacyOpeningHours {
  schedules?: Record<string, LegacyDaySchedule>;
}

const LEGACY_DAY_TO_CANONICAL: Record<string, string> = {
  sunday: 'domingo',
  monday: 'segunda',
  tuesday: 'terca',
  wednesday: 'quarta',
  thursday: 'quinta',
  friday: 'sexta',
  saturday: 'sabado',
};

function isDaySchedule(value: unknown): value is LegacyDaySchedule {
  if (!value || typeof value !== 'object') return false;
  const schedule = value as Record<string, unknown>;
  return typeof schedule.open === 'string' && typeof schedule.close === 'string';
}

/** Normaliza canonico (PT) ou legado (`schedules`/EN); invalido => null. */
function toCanonicalHours(
  openingHours: BusinessHours | LegacyOpeningHours | null | undefined,
): BusinessHours | null {
  if (!openingHours || typeof openingHours !== 'object') return null;

  const legacy = (openingHours as LegacyOpeningHours).schedules;
  const source: Record<string, unknown> =
    legacy && typeof legacy === 'object'
      ? legacy
      : (openingHours as Record<string, unknown>);

  const canonical: BusinessHours = {};
  for (const [day, schedule] of Object.entries(source)) {
    const canonicalDay = isValidWeekDay(day)
      ? day
      : LEGACY_DAY_TO_CANONICAL[day];
    if (!canonicalDay || !isDaySchedule(schedule)) continue;
    canonical[canonicalDay] = {
      open: schedule.open,
      close: schedule.close,
      closed: schedule.closed === true,
    };
  }

  return Object.keys(canonical).length > 0 ? canonical : null;
}

export class OpeningHoursService {
  static calculateStatus(
    openingHours: BusinessHours | LegacyOpeningHours | null | undefined,
    nowOrTimezone: Date | string = new Date(),
  ): OpeningStatus {
    const now = nowOrTimezone instanceof Date ? nowOrTimezone : new Date();
    const canonical = toCanonicalHours(openingHours);
    const detail = getOpeningStatusDetail(canonical, now);
    return {
      state: detail.state,
      is_open: detail.state === 'unknown' ? null : detail.isOpen,
      status_text: detail.message,
      ...(detail.nextChange
        ? {
            next_change: {
              time: detail.nextChange.time,
              action: detail.nextChange.action,
              day_offset: detail.nextChange.dayOffset,
            },
          }
        : {}),
    };
  }
}
