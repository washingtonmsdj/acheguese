import { describe, expect, it } from "vitest";
import {
  getRideScheduleError,
  getRideScheduleWindow,
  resolveDepartureTimeIso,
  toLocalDateTimeInputValue,
} from "@/core/mobility/utils/departureTime";

const now = new Date(2026, 11, 22, 9, 0, 30);
const at = (hours: number) =>
  toLocalDateTimeInputValue(new Date(now.getTime() + hours * 3_600_000));

describe("horário de saída", () => {
  it("vai e volta sem mudar de fuso", () => {
    const value = toLocalDateTimeInputValue(new Date(2026, 11, 22, 21, 5));
    expect(value).toBe("2026-12-22T21:05");
    expect(new Date(value).getHours()).toBe(21);
  });

  it("corrida imediata sai agora, mesmo com horário antigo no formulário", () => {
    expect(resolveDepartureTimeIso(false, "2020-01-01T10:00", now)).toBe(now.toISOString());
  });

  it("aceita de 2 horas a 7 dias", () => {
    expect(getRideScheduleError("", now)).toBeTruthy();
    expect(getRideScheduleError("abc", now)).toBeTruthy();
    expect(getRideScheduleError(at(1), now)).toContain("2 horas");
    expect(getRideScheduleError(at(3), now)).toBeNull();
    expect(getRideScheduleError(at(24 * 8), now)).toContain("7 dias");
  });

  it("o mínimo sugerido pelo campo é um horário aceito", () => {
    const { min } = getRideScheduleWindow(now);
    expect(getRideScheduleError(toLocalDateTimeInputValue(min), now)).toBeNull();
  });
});
