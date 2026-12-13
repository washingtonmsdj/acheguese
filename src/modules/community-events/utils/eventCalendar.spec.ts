import { describe, expect, it } from 'vitest';
import {
  buildGoogleCalendarUrl,
  buildICalendar,
  escapeICalendarText,
  eventICalendarFileName,
  groupEventsByDayInMonth,
  resolveEventInterval,
} from './eventCalendar';
import type { Event } from '../types';

function makeEvent(overrides: Partial<Event>): Event {
  return {
    id: 'e1',
    slug: 'festa-da-musica',
    title: 'Festa da Música',
    description: 'Show no bairro',
    start_date: '2026-12-11T18:00:00',
    location: { type: 'physical', address: 'Praça Central, Salvador' },
    ...overrides,
  } as Event;
}

describe('groupEventsByDayInMonth — intervalo', () => {
  it('evento de vários dias aparece em todos os dias do intervalo', () => {
    const festival = makeEvent({ end_date: '2026-12-13T23:00:00' });
    const grouped = groupEventsByDayInMonth([festival], 2026, 11);
    expect([...grouped.keys()]).toEqual([11, 12, 13]);
  });

  it('atravessa a virada do mês nos dois meses', () => {
    const virada = makeEvent({ start_date: '2026-12-30T18:00:00', end_date: '2027-01-02T23:00:00' });
    expect([...groupEventsByDayInMonth([virada], 2026, 11).keys()]).toEqual([30, 31]);
    expect([...groupEventsByDayInMonth([virada], 2027, 0).keys()]).toEqual([1, 2]);
  });

  it('terminar à meia-noite não ocupa o dia seguinte', () => {
    const festa = makeEvent({ start_date: '2026-12-11T20:00:00', end_date: '2026-12-12T00:00:00' });
    expect([...groupEventsByDayInMonth([festa], 2026, 11).keys()]).toEqual([11]);
  });

  it('data inválida e evento fora do mês ficam fora, sem inventar', () => {
    const invalido = makeEvent({ id: 'inv', start_date: 'nao-e-data' });
    const novembro = makeEvent({ id: 'nov', start_date: '2026-11-10T19:00:00', end_date: '2026-11-10T22:00:00' });
    expect(groupEventsByDayInMonth([invalido, novembro], 2026, 11).size).toBe(0);
  });
});

describe('resolveEventInterval', () => {
  it('fim inválido ou antes do início vira início + 2h', () => {
    const start = '2026-12-11T18:00:00';
    expect(resolveEventInterval(makeEvent({ start_date: start, end_date: 'lixo' }))?.end.getTime())
      .toBe(new Date(start).getTime() + 2 * 60 * 60 * 1000);
    expect(resolveEventInterval(makeEvent({ start_date: start, end_date: '2026-12-11T10:00:00' }))?.end.getTime())
      .toBe(new Date(start).getTime() + 2 * 60 * 60 * 1000);
  });

  it('início inválido devolve null', () => {
    expect(resolveEventInterval(makeEvent({ start_date: 'nao-e-data' }))).toBeNull();
  });
});

describe('exportação calendário', () => {
  it('iCal escapa vírgula, ponto e vírgula, barra e quebra de linha', () => {
    expect(escapeICalendarText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    const ical = buildICalendar(
      makeEvent({ title: 'Festa, parte 1; abertura', end_date: '2026-12-11T22:00:00' }),
      new Date('2026-12-01T12:00:00Z'),
    );
    expect(ical).toContain('SUMMARY:Festa\\, parte 1\\; abertura');
    expect(ical).toContain('LOCATION:Praça Central\\, Salvador');
    expect(ical).toMatch(/DTSTART:20261211T\d{6}Z/);
    expect(ical).toMatch(/DTEND:2026121[12]T\d{6}Z/);
  });

  it('início inválido não gera iCal nem URL do Google (sem exceção)', () => {
    const invalido = makeEvent({ start_date: 'nao-e-data' });
    expect(buildICalendar(invalido)).toBeNull();
    expect(buildGoogleCalendarUrl(invalido)).toBeNull();
  });

  it('URL do Google leva intervalo válido mesmo com fim quebrado', () => {
    const url = buildGoogleCalendarUrl(makeEvent({ end_date: 'lixo' }));
    expect(url).toMatch(/dates=20261211T\d{6}Z%2F20261211T\d{6}Z/);
  });

  it('nome do .ics cai pro id e saneia caractere estranho', () => {
    expect(eventICalendarFileName({ slug: '', id: 'abc/123' })).toBe('abc-123.ics');
    expect(eventICalendarFileName({ slug: 'festa-da-musica', id: 'e1' })).toBe('festa-da-musica.ics');
  });
});
