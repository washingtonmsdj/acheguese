import { describe, expect, it } from 'vitest';

import {
  buildCommunityEventInput,
  buildEventsOrganizerFormData,
  getEventsOrganizerValidationIssues,
  type EventsOrganizerField,
  type EventsOrganizerFormData,
} from './EventsOrganizerForm.model';

function validForm(overrides: Partial<EventsOrganizerFormData> = {}): EventsOrganizerFormData {
  return {
    ...buildEventsOrganizerFormData(null),
    title: 'Festa do bairro',
    description: 'Descricao do evento',
    startDate: '2027-03-10T14:00',
    venueName: 'Praca central',
    address: 'Rua A, 100',
    city: 'Salvador',
    state: 'BA',
    isFree: true,
    ...overrides,
  };
}

function fieldsOf(form: EventsOrganizerFormData): EventsOrganizerField[] {
  return getEventsOrganizerValidationIssues(form).map((issue) => issue.field);
}

describe('getEventsOrganizerValidationIssues — datas e numeros', () => {
  it('formulario valido nao tem issues', () => {
    expect(getEventsOrganizerValidationIssues(validForm())).toEqual([]);
    expect(
      getEventsOrganizerValidationIssues(validForm({ endDate: '2027-03-10T18:00' })),
    ).toEqual([]);
  });

  it('data de inicio invalida e recusada (antes passava so com texto)', () => {
    expect(fieldsOf(validForm({ startDate: 'nao-e-data' }))).toContain('startDate');
  });

  it('data de fim invalida e recusada', () => {
    expect(fieldsOf(validForm({ endDate: 'amanha' }))).toContain('endDate');
  });

  it('fim antes do inicio e recusado', () => {
    expect(fieldsOf(validForm({ endDate: '2027-03-10T10:00' }))).toContain('endDate');
  });

  it('duracao negativa ou NaN e recusada', () => {
    expect(fieldsOf(validForm({ durationMinutes: -5 }))).toContain('durationMinutes');
    expect(fieldsOf(validForm({ durationMinutes: Number.NaN }))).toContain('durationMinutes');
  });

  it('capacidade fracionaria, NaN ou negativa e recusada', () => {
    expect(fieldsOf(validForm({ capacity: 2.5 }))).toContain('capacity');
    expect(fieldsOf(validForm({ capacity: Number.NaN }))).toContain('capacity');
    expect(fieldsOf(validForm({ capacity: -1 }))).toContain('capacity');
    expect(fieldsOf(validForm({ capacity: 50 }))).not.toContain('capacity');
  });

  it('ingresso pago com preco NaN e recusado (NaN <= 0 era falso)', () => {
    expect(fieldsOf(validForm({ isFree: false, ticketPrice: Number.NaN }))).toContain(
      'ticketPrice',
    );
    expect(fieldsOf(validForm({ isFree: false, ticketPrice: 25 }))).not.toContain('ticketPrice');
  });
});

describe('buildCommunityEventInput — capacidade', () => {
  it('capacidade fracionaria nao vira max_participants', () => {
    expect(buildCommunityEventInput(validForm({ capacity: 2.5 })).max_participants).toBeUndefined();
    expect(buildCommunityEventInput(validForm({ capacity: 10 })).max_participants).toBe(10);
  });
});
