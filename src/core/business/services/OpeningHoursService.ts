/**
 * OpeningHoursService - adaptador de status de abertura (Gastronomia/Business)
 *
 * SSOT da regra "aberto agora" no cliente: `openingHoursHelpers`
 * (shape canonico de `business_data.opening_hours`, gravado pelo broker:
 * `{ segunda: { open, close, closed }, ... }`, com overnight da vespera).
 * Este servico NAO reimplementa a regra: normaliza o shape legado
 * `{ schedules: { monday: { open, close } } }` para o canonico e delega.
 * Shape desconhecido/invalido => "Horario nao informado" com
 * `is_open: null` (tri-estado onda 22: nunca afirma aberto nem fechado
 * sem base; false so com semana declarada).
 *
 * Fuso: o parametro `timezone` e legado e NAO e aplicado (o helper usa o
 * relogio do aparelho). O fuso do negocio e autoridade do D2/SQL
 * (`business_operation_config.timezone` + RPC), pos-#660; ate la nenhum
 * chamador deve tratar este resultado como avaliado no fuso do negocio.
 */

import { isValidWeekDay } from '../constants/weekDays';
import type { BusinessHours } from '../types';
import { getOpeningStatus } from '../utils/openingHoursHelpers';

export interface OpeningStatus {
  is_open: boolean | null;
  status_text: string;
  next_change?: {
    time: string;
    action: 'opens' | 'closes';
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
    // Legado: aceito por compatibilidade, nao aplicado (ver cabecalho).
    _timezone: string = 'America/Bahia',
  ): OpeningStatus {
    const canonical = toCanonicalHours(openingHours);
    if (!canonical) {
      return { is_open: null, status_text: 'Horário não informado' };
    }

    const status = getOpeningStatus(canonical);
    if (status.isOpen === null) {
      return { is_open: null, status_text: status.message };
    }
    const time = status.nextChange?.match(/(\d{2}:\d{2})/)?.[1];

    if (status.isOpen) {
      return {
        is_open: true,
        status_text: status.message,
        ...(time ? { next_change: { time, action: 'closes' as const } } : {}),
      };
    }

    if (status.nextChange?.startsWith('Abre') && time) {
      return {
        is_open: false,
        status_text: status.nextChange,
        next_change: { time, action: 'opens' },
      };
    }

    return { is_open: false, status_text: status.message };
  }
}
