import { afterEach, describe, expect, it, vi } from 'vitest';

import { OpeningHoursService } from '@/core/business/services/OpeningHoursService';

describe('OpeningHoursService (adaptador do SSOT openingHoursHelpers)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shape canonico do broker: overnight da vespera mantem aberto as 01:00', () => {
    vi.useFakeTimers();
    // Sabado 2026-09-26 01:00; expediente de sexta 18:00-02:00.
    vi.setSystemTime(new Date(2026, 8, 26, 1, 0, 0));

    expect(
      OpeningHoursService.calculateStatus({
        sexta: { open: '18:00', close: '02:00' },
        sabado: { open: '18:00', close: '02:00' },
      }),
    ).toEqual({
      is_open: true,
      status_text: 'Aberto agora',
      next_change: { time: '02:00', action: 'closes' },
    });
  });

  it('shape legado schedules/EN e normalizado, overnight incluido', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 26, 1, 0, 0));

    expect(
      OpeningHoursService.calculateStatus({
        schedules: { friday: { open: '18:00', close: '02:00' } },
      }).is_open,
    ).toBe(true);
  });

  it('fechado antes de abrir informa proxima abertura', () => {
    vi.useFakeTimers();
    // Domingo 2026-09-27 08:00.
    vi.setSystemTime(new Date(2026, 8, 27, 8, 0, 0));

    expect(
      OpeningHoursService.calculateStatus({
        domingo: { open: '09:00', close: '18:00' },
      }),
    ).toEqual({
      is_open: false,
      status_text: 'Abre às 09:00',
      next_change: { time: '09:00', action: 'opens' },
    });
  });

  it('shape invalido/ausente e tri-estado: nao afirma aberto nem fechado', () => {
    for (const input of [null, undefined, {}, { schedules: {} }]) {
      expect(OpeningHoursService.calculateStatus(input)).toEqual({
        is_open: null,
        status_text: 'Horário não informado',
      });
    }
  });
});
