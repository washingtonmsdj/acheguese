import { afterEach, describe, expect, it, vi } from "vitest";

import type { BusinessHours } from "@/core/business/types";
import {
  getNextOpeningTime,
  getOpeningHoursSummary,
  getOpeningStatus,
  getScheduledDays,
  hasOpeningHours,
  isOpen24Hours,
  isOpenEveryDay,
  isOpenNow,
  isOpeningRangeActiveAt,
  isValidOpeningRange,
  normalizeBusinessHours,
  resolveOpenNow,
} from "@/core/business/utils/openingHoursHelpers";

const overnightSchedule: BusinessHours = {
  sexta: { open: "18:00", close: "02:00" },
  sabado: { open: "18:00", close: "02:00" },
  domingo: { open: "10:00", close: "18:00" },
};

describe("openingHoursHelpers", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps a business open after midnight when the previous day closes later", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 26, 1, 0, 0));

    expect(isOpenNow(overnightSchedule)).toBe(true);
    expect(getOpeningStatus(overnightSchedule)).toEqual({
      isOpen: true,
      state: "open",
      message: "Aberto agora",
      nextChange: "Fecha às 02:00",
    });
  });

  it("does not reuse an opening time from earlier on the same day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 27, 19, 0, 0));

    const schedule: BusinessHours = {
      domingo: { open: "09:00", close: "18:00" },
      segunda: { open: "08:00", close: "17:00" },
    };

    expect(isOpenNow(schedule)).toBe(false);
    expect(getNextOpeningTime(schedule)).toBe("Abre amanhã às 08:00");
  });

  it("reports today's upcoming opening while it is still ahead", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 27, 8, 0, 0));

    const schedule: BusinessHours = {
      domingo: { open: "09:00", close: "18:00" },
    };

    expect(getOpeningStatus(schedule)).toEqual({
      isOpen: false,
      state: "closed",
      message: "Fechado agora",
      nextChange: "Abre às 09:00",
    });
  });

<<<<<<< ours
  // Regra unica de fronteira/24h (onda 15): [abre, fecha] inclusivo no
  // minuto do fechamento; 24h = 00:00-23:59; abre == fecha invalido.
  // 2026-09-28 e segunda-feira.
  it("keeps the closing minute open and closes the minute after", () => {
    vi.useFakeTimers();
    const schedule: BusinessHours = {
      segunda: { open: "09:00", close: "18:00" },
    };

    vi.setSystemTime(new Date(2026, 8, 28, 8, 59, 0));
    expect(isOpenNow(schedule)).toBe(false);
    vi.setSystemTime(new Date(2026, 8, 28, 9, 0, 0));
    expect(isOpenNow(schedule)).toBe(true);
    vi.setSystemTime(new Date(2026, 8, 28, 18, 0, 0));
    expect(isOpenNow(schedule)).toBe(true);
    vi.setSystemTime(new Date(2026, 8, 28, 18, 1, 0));
    expect(isOpenNow(schedule)).toBe(false);
  });

  it("keeps the overnight closing minute open on the next day", () => {
    vi.useFakeTimers();
    // 2026-09-26 e sabado; faixa de sexta 18:00-02:00.
    vi.setSystemTime(new Date(2026, 8, 26, 2, 0, 0));
    expect(isOpenNow(overnightSchedule)).toBe(true);
    vi.setSystemTime(new Date(2026, 8, 26, 2, 1, 0));
    expect(isOpenNow(overnightSchedule)).toBe(false);
  });

  it("treats 00:00-23:59 as the canonical 24h range, open at 23:59", () => {
    vi.useFakeTimers();
    const schedule: BusinessHours = {
      segunda: { open: "00:00", close: "23:59" },
    };

    vi.setSystemTime(new Date(2026, 8, 28, 0, 0, 0));
    expect(isOpenNow(schedule)).toBe(true);
    expect(isOpen24Hours(schedule)).toBe(true);
    vi.setSystemTime(new Date(2026, 8, 28, 23, 59, 0));
    expect(isOpenNow(schedule)).toBe(true);
  });

  it("never treats 00:00-00:00 as 24h and skips it as next opening", () => {
    vi.useFakeTimers();
    const schedule: BusinessHours = {
      segunda: { open: "00:00", close: "00:00" },
      terca: { open: "08:00", close: "17:00" },
    };

    vi.setSystemTime(new Date(2026, 8, 28, 0, 0, 0));
    expect(isOpenNow(schedule)).toBe(false);
    expect(isOpen24Hours(schedule)).toBe(false);
    vi.setSystemTime(new Date(2026, 8, 28, 12, 0, 0));
    expect(isOpenNow(schedule)).toBe(false);
    expect(getNextOpeningTime(schedule)).toBe("Abre amanhã às 08:00");
  });

  it("fails closed on equal or malformed ranges", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 9, 0, 0));
    expect(
      isOpenNow({ segunda: { open: "09:00", close: "09:00" } }),
    ).toBe(false);

    expect(isValidOpeningRange("09:00", "18:00")).toBe(true);
    expect(isValidOpeningRange("00:00", "23:59")).toBe(true);
    expect(isValidOpeningRange("00:00", "00:00")).toBe(false);
    expect(isValidOpeningRange("9h", "18:00")).toBe(false);
    expect(isOpeningRangeActiveAt("18:00", "02:00", 2 * 60, true)).toBe(true);
    expect(isOpeningRangeActiveAt("18:00", "02:00", 2 * 60 + 1, true)).toBe(
      false,
    );
    expect(isOpeningRangeActiveAt("lixo", "18:00", 12 * 60)).toBe(false);
  });

  // Shape do produtor (onda 18): editor e broker g36 so produzem
  // HH:MM zero-padded e dia PT sem acento. O parser anterior aceitava
  // "09:" (=09:00), ":30" (=00:30), "09:00:99", "9:0", espacos e
  // "+09:00" como horario valido, e quebrava com open nao-string.
  it("rejects non-canonical producer times instead of guessing", () => {
    for (const bad of [
      "09:",
      ":30",
      "09:00:99",
      "9:0",
      "9:00",
      " 09:00",
      "09:00 ",
      "+09:00",
      "09.0:00",
      "24:00",
      "09:60",
    ]) {
      expect(isValidOpeningRange(bad, "18:00")).toBe(false);
      expect(isOpeningRangeActiveAt(bad, "18:00", 12 * 60)).toBe(false);
    }
    expect(isValidOpeningRange("09:00", "18:00")).toBe(true);
    expect(
      isValidOpeningRange(undefined as unknown as string, "18:00"),
    ).toBe(false);
    expect(isValidOpeningRange(9 as unknown as string, "18:00")).toBe(false);
  });

  it("fails closed without throwing on malformed producer shapes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 12, 0, 0)); // segunda
    const malformed = [
      { segunda: { open: "09:", close: "18:00" } },
      { segunda: { close: "18:00" } },
      { segunda: "09:00-18:00" },
      { segunda: null },
      { segunda: { open: "09:00", close: "18:00", closed: "false" } },
      { "terça": { open: "09:00", close: "18:00" } },
      { monday: { open: "09:00", close: "18:00" } },
    ] as unknown as BusinessHours[];
    for (const source of malformed) {
      expect(isOpenNow(source)).toBe(false);
      expect(hasOpeningHours(source)).toBe(false);
      expect(getScheduledDays(source)).toEqual([]);
      expect(getOpeningStatus(source).message).toBe("Horário não informado");
    }
    // Entrada valida ao lado de malformada continua valendo.
    const mixed = {
      segunda: { open: "09:00", close: "18:00" },
      "terça": { open: "09:00", close: "18:00" },
    } as unknown as BusinessHours;
    expect(isOpenNow(mixed)).toBe(true);
    expect(getScheduledDays(mixed)).toEqual(["segunda"]);
  });

  it("keeps closed:true as closed and never as defined opening", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 12, 0, 0)); // segunda
    const source: BusinessHours = {
      segunda: { open: "00:00", close: "00:00", closed: true },
      terca: { open: "09:00", close: "18:00" },
    };
    expect(isOpenNow(source)).toBe(false);
    expect(hasOpeningHours(source)).toBe(true);
    expect(getScheduledDays(source)).toEqual(["terca"]);
    expect(isOpenEveryDay(source)).toBe(false);
    expect(getOpeningStatus(source).message).toBe("Fechado hoje");
    expect(getOpeningHoursSummary(source)).toBe("terca: 09:00 - 18:00");
  });

  it("normalizeBusinessHours is the single producer-shape gate", () => {
    expect(normalizeBusinessHours(null)).toBeUndefined();
    expect(normalizeBusinessHours("09:00-18:00")).toBeUndefined();
    expect(
      normalizeBusinessHours({ monday: { open: "09:00", close: "18:00" } }),
    ).toBeUndefined();
    expect(
      normalizeBusinessHours({
        segunda: { open: "09:00", close: "18:00", closed: "true" },
      }),
    ).toBeUndefined();
    expect(
      normalizeBusinessHours({
        segunda: { open: "09:00", close: "18:00" },
        terca: { open: "00:00", close: "00:00", closed: true },
        quarta: { open: "09:", close: "18:00" },
      }),
    ).toEqual({
      segunda: { open: "09:00", close: "18:00", closed: false },
      terca: { open: "00:00", close: "00:00", closed: true },
    });
  });

  it("announces 24h instead of closing at 23:59", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 12, 0, 0)); // segunda
    expect(
      getOpeningStatus({ segunda: { open: "00:00", close: "23:59" } }),
    ).toEqual({
      isOpen: true,
      message: "Aberto agora",
      nextChange: "Aberto 24 horas",
    });
  });
  it("resolveOpenNow is tri-state: unknown is null, never affirmed closed", () => {
    // Sem horario definido (ausente, vazio ou so shape malformado) o
    // estado e desconhecido: superficie nao mostra badge "Fechado" nem
    // afirma aberto. O helper local da CategoryBusinessPage devolvia
    // false para {} e para dia ausente, e true p/ abre == fecha.
    expect(resolveOpenNow(undefined)).toBeNull();
    expect(resolveOpenNow({})).toBeNull();
    expect(
      resolveOpenNow({
        segunda: { open: "09:00", close: "09:00" },
      }),
    ).toBeNull();
    expect(
      resolveOpenNow({
        monday: { open: "09:00", close: "18:00" },
      } as unknown as BusinessHours),
    ).toBeNull();
    // Dia declarado fechado e fechado (false), nao desconhecido.
    expect(
      resolveOpenNow(
        { segunda: { open: "00:00", close: "00:00", closed: true } },
        new Date(2026, 8, 28, 12, 0),
      ),
    ).toBe(false);
    // Semana declarada: dia ausente = fechado nele (mesma semantica da
    // projecao da vitrine, onda 16), nao desconhecido.
    expect(
      resolveOpenNow(
        { segunda: { open: "09:00", close: "18:00" } },
        new Date(2026, 8, 30, 12, 0), // quarta
      ),
    ).toBe(false);
  });

  it("resolveOpenNow covers overnight evening and early morning", () => {
    // 2026-09-25 sexta, 26 sabado. A implementacao local antiga
    // comparava strings so do dia corrente: 18:00-02:00 nunca estava
    // aberto (nem as 19:00, nem as 01:00 da madrugada seguinte).
    expect(resolveOpenNow(overnightSchedule, new Date(2026, 8, 25, 19, 0))).toBe(true);
    expect(resolveOpenNow(overnightSchedule, new Date(2026, 8, 25, 17, 59))).toBe(false);
    expect(resolveOpenNow(overnightSchedule, new Date(2026, 8, 26, 1, 0))).toBe(true);
    expect(resolveOpenNow(overnightSchedule, new Date(2026, 8, 26, 2, 0))).toBe(true);
    expect(resolveOpenNow(overnightSchedule, new Date(2026, 8, 26, 2, 1))).toBe(false);
    // Fronteira inclusiva e 24h canonico, regra unica da onda 15.
    expect(
      resolveOpenNow(
        { segunda: { open: "09:00", close: "18:00" } },
        new Date(2026, 8, 28, 18, 0),
      ),
    ).toBe(true);
    expect(
      resolveOpenNow(
        { segunda: { open: "00:00", close: "23:59" } },
        new Date(2026, 8, 28, 23, 59),
      ),
    ).toBe(true);
=======
  it("sem horário ou com horário ilegível é unknown, nunca fechado inventado", () => {
    vi.useFakeTimers();
    // Domingo 2026-09-27 10:00
    vi.setSystemTime(new Date(2026, 8, 27, 10, 0, 0));

    expect(getOpeningStatus(undefined)).toEqual({
      isOpen: false,
      state: "unknown",
      message: "Horário não informado",
    });
    expect(getOpeningStatus({})).toMatchObject({ state: "unknown" });
    expect(
      getOpeningStatus({ domingo: { open: "25:99", close: "18:00" } }),
    ).toEqual({
      isOpen: false,
      state: "unknown",
      message: "Horário não informado",
    });
    expect(
      getOpeningStatus({ domingo: { open: "08:00", close: "" } }),
    ).toMatchObject({ state: "unknown" });
    // Próxima abertura também não anuncia horário ilegível de outro dia.
    expect(
      getNextOpeningTime({
        domingo: { open: "25:99", close: "18:00" },
        segunda: { open: "08:00", close: "17:00" },
      }),
    ).toBe("Abre amanhã às 08:00");
>>>>>>> theirs
  });
});
