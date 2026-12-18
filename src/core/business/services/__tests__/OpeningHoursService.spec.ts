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
      state: 'open',
      is_open: true,
      status_text: 'Aberto agora',
      next_change: { time: '02:00', action: 'closes', day_offset: 0 },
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
      state: 'closed',
      is_open: false,
      status_text: 'Abre às 09:00',
      next_change: { time: '09:00', action: 'opens', day_offset: 0 },
    });
  });

  it('shape invalido/ausente e tri-estado: nao afirma aberto nem fechado', () => {
    for (const input of [null, undefined, {}, { schedules: {} }]) {
      expect(OpeningHoursService.calculateStatus(input)).toEqual({
        state: 'unknown',
        is_open: null,
        status_text: 'Horário não informado',
      });
    }
  });
});

import type { BusinessHours } from "../../types/Business";

// Formato canonico que o Gestor grava (BusinessOpeningHoursPage):
// chaves em portugues + closed, sem wrapper `schedules`.
const gestorHours: BusinessHours = {
  sexta: { open: "18:00", close: "23:00", closed: false },
  sabado: { open: "18:00", close: "02:00", closed: false },
  domingo: { open: "10:00", close: "15:00", closed: false },
  segunda: { open: "00:00", close: "00:00", closed: true },
};

describe("OpeningHoursService (ponte Gestor -> portal)", () => {
  it("le o horario do Gestor e marca aberto agora com hora de fechar", () => {
    // Sexta 2026-09-25 19:00 local
    const status = OpeningHoursService.calculateStatus(
      gestorHours,
      new Date(2026, 8, 25, 19, 0),
    );
    expect(status).toEqual({
      state: "open",
      is_open: true,
      status_text: "Aberto agora",
      next_change: { time: "23:00", action: "closes", day_offset: 0 },
    });
  });

  it("mantem aberto apos meia-noite no expediente que vira o dia", () => {
    // Domingo 2026-09-27 01:00, expediente de sabado ate 02:00
    const status = OpeningHoursService.calculateStatus(
      gestorHours,
      new Date(2026, 8, 27, 1, 0),
    );
    expect(status.state).toBe("open");
    expect(status.next_change).toEqual({
      time: "02:00",
      action: "closes",
      day_offset: 0,
    });
  });

  it("fechado antes de abrir anuncia a abertura de hoje", () => {
    const status = OpeningHoursService.calculateStatus(
      gestorHours,
      new Date(2026, 8, 27, 8, 0),
    );
    expect(status).toMatchObject({
      state: "closed",
      is_open: false,
      status_text: "Abre às 10:00",
      next_change: { time: "10:00", action: "opens", day_offset: 0 },
    });
  });

  it("dia marcado closed no Gestor nao abre e aponta o proximo dia", () => {
    // Segunda 2026-09-28 12:00 fechada; proxima abertura sexta 18:00
    const status = OpeningHoursService.calculateStatus(
      gestorHours,
      new Date(2026, 8, 28, 12, 0),
    );
    expect(status.state).toBe("closed");
    expect(status.status_text).toBe("Abre sexta às 18:00");
    expect(status.next_change?.day_offset).toBe(4);
  });

  it("sem horario informado e unknown, nao fechado", () => {
    for (const hours of [undefined, null, {}]) {
      expect(
        OpeningHoursService.calculateStatus(hours, new Date(2026, 8, 25, 19, 0)),
      ).toEqual({
        state: "unknown",
        is_open: null,
        status_text: "Horário não informado",
        next_change: undefined,
      });
    }
  });

  it("formato legado {schedules:{monday}} e normalizado pelo adaptador (main)", () => {
    const legacy = {
      schedules: { friday: { open: "18:00", close: "23:00" } },
    } as unknown as BusinessHours;
    expect(
      OpeningHoursService.calculateStatus(legacy, new Date(2026, 8, 25, 19, 0))
        .state,
    ).toBe("open");
  });
});
