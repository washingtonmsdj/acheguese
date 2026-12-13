import type { Event } from '../types';

/** Duração assumida quando o fim falta, é inválido ou não passa do início. */
export const DEFAULT_EVENT_DURATION_MS = 2 * 60 * 60 * 1000;

export interface EventInterval {
  start: Date;
  end: Date;
}

/**
 * Intervalo válido do evento, ou null se o início não é uma data.
 * Fim ausente/inválido/menor-igual ao início vira início + 2h — exportar
 * intervalo invertido ou quebrar no toISOString() nunca é opção.
 */
export function resolveEventInterval(
  event: Pick<Event, 'start_date' | 'end_date'>,
): EventInterval | null {
  const start = new Date(event.start_date);
  if (Number.isNaN(start.getTime())) return null;

  const rawEnd = event.end_date ? new Date(event.end_date) : null;
  const end =
    rawEnd && !Number.isNaN(rawEnd.getTime()) && rawEnd.getTime() > start.getTime()
      ? rawEnd
      : new Date(start.getTime() + DEFAULT_EVENT_DURATION_MS);

  return { start, end };
}

/**
 * Agrupa eventos por dia do mês exibido cobrindo o INTERVALO inteiro:
 * festival de sexta a domingo aparece nos três dias, inclusive quando
 * atravessa a virada do mês. Evento que termina exatamente à meia-noite
 * não ocupa o dia seguinte. A iteração é limitada à interseção com o mês,
 * então evento de anos não trava o calendário.
 */
export function groupEventsByDayInMonth(
  events: Event[],
  year: number,
  month: number,
): Map<number, Event[]> {
  const grouped = new Map<number, Event[]>();
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 1); // exclusivo

  for (const event of events) {
    const interval = resolveEventInterval(event);
    if (!interval) continue;

    const from = new Date(Math.max(interval.start.getTime(), monthStart.getTime()));
    const to = new Date(Math.min(interval.end.getTime(), monthEnd.getTime()));
    if (from.getTime() >= to.getTime() && interval.start.getTime() >= monthEnd.getTime()) continue;
    if (interval.end.getTime() <= monthStart.getTime()) continue;

    // Primeiro dia ocupado dentro do mês; último dia com algum instante do evento.
    const firstDay = from.getDate();
    const lastInstant = new Date(Math.min(interval.end.getTime(), monthEnd.getTime()) - 1);
    const lastDay = Math.max(firstDay, lastInstant.getDate());

    for (let day = firstDay; day <= lastDay; day += 1) {
      grouped.set(day, [...(grouped.get(day) ?? []), event]);
    }
  }

  return grouped;
}

/** Formato UTC do Google Calendar / iCal: 20261212T220000Z */
export function formatCalendarDateUtc(date: Date): string {
  return `${date.toISOString().replace(/[-:]/g, '').split('.').at(0) ?? ''}Z`;
}

/** Escape de texto do RFC 5545: barra, ponto e vírgula, vírgula e quebra de linha. */
export function escapeICalendarText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Conteúdo .ics do evento, ou null se o início é inválido. */
export function buildICalendar(event: Event, now: Date = new Date()): string | null {
  const interval = resolveEventInterval(event);
  if (!interval) return null;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Achegue-se//Events//PT',
    'BEGIN:VEVENT',
    `UID:${escapeICalendarText(event.id)}@achegue-se.com`,
    `DTSTAMP:${formatCalendarDateUtc(now)}`,
    `DTSTART:${formatCalendarDateUtc(interval.start)}`,
    `DTEND:${formatCalendarDateUtc(interval.end)}`,
    `SUMMARY:${escapeICalendarText(event.title ?? '')}`,
    `DESCRIPTION:${escapeICalendarText(event.description ?? '')}`,
    `LOCATION:${escapeICalendarText(event.location?.address ?? '')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/** URL do Google Calendar, ou null se o início é inválido. */
export function buildGoogleCalendarUrl(event: Event): string | null {
  const interval = resolveEventInterval(event);
  if (!interval) return null;

  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.append('action', 'TEMPLATE');
  url.searchParams.append('text', event.title ?? '');
  url.searchParams.append(
    'dates',
    `${formatCalendarDateUtc(interval.start)}/${formatCalendarDateUtc(interval.end)}`,
  );
  url.searchParams.append('details', event.description ?? '');
  url.searchParams.append('location', event.location?.address ?? '');
  return url.toString();
}

/** Nome de arquivo .ics seguro, mesmo sem slug. */
export function eventICalendarFileName(event: Pick<Event, 'slug' | 'id'>): string {
  const base = (event.slug || event.id || 'evento').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');
  return `${base || 'evento'}.ics`;
}
