import { describe, expect, it } from "vitest";

import { WEEK_DAYS } from "@/core/business/constants/weekDays";
import { updateBusinessSchema } from "@/shared/schemas/business/businessSchemas";
import {
  BUSINESS_HOURS_DAY_KEYS,
  businessHoursRecordToRows,
} from "@/shared/validation/businessHoursShape";

/**
 * Onda 20 (Gastronomia B) — escritor irmão de horários.
 *
 * `toBusinessHoursRows` (business.mutations) era um segundo escritor sem a
 * porta de shape da onda 19: dia desconhecido era DESCARTADO em silêncio
 * (ex.: "terça" com acento sumia), duplicado após normalização virava
 * last-wins, `25:99` passava pelo schema (`\d{2}:\d{2}`) e abre==fecha
 * aberto gravava ambíguo. A correção é uma porta única de shape em
 * `shared/validation/businessHoursShape`, usada por schema, mutations e
 * BusinessHoursService (onda 19).
 */
describe("businessHoursRecordToRows (SSOT de shape)", () => {
  it("chaves do shape espelham WEEK_DAYS (SSOT de dias)", () => {
    expect([...BUSINESS_HOURS_DAY_KEYS].sort()).toEqual([...WEEK_DAYS].sort());
  });

  it("aceita overnight, fechado 00:00, caixa e acento (terça/sábado)", () => {
    const result = businessHoursRecordToRows({
      Segunda: { open: "18:00", close: "02:00" },
      "terça": { open: "08:00", close: "18:00" },
      "sábado": { open: "00:00", close: "00:00", closed: true },
      domingo: { closed: true },
    });
    expect(result).toEqual({
      rows: [
        { day_of_week: 1, opens_at: "18:00", closes_at: "02:00", is_closed: false },
        { day_of_week: 2, opens_at: "08:00", closes_at: "18:00", is_closed: false },
        { day_of_week: 6, opens_at: "00:00", closes_at: "00:00", is_closed: true },
        { day_of_week: 0, opens_at: "00:00", closes_at: "00:00", is_closed: true },
      ],
    });
  });

  it("objeto vazio continua sendo lista vazia explícita", () => {
    expect(businessHoursRecordToRows({})).toEqual({ rows: [] });
  });

  it.each([
    ["dia desconhecido não some em silêncio", { feriado: { open: "08:00", close: "18:00" } }],
    ["duplicado após normalização", {
      terca: { open: "08:00", close: "18:00" },
      "terça": { open: "09:00", close: "19:00" },
    }],
    ["hora fora do relógio", { segunda: { open: "25:00", close: "18:00" } }],
    ["minuto fora do relógio", { segunda: { open: "08:00", close: "18:60" } }],
    ["abre==fecha aberto", { segunda: { open: "08:00", close: "08:00" } }],
    ["aberto sem fechamento (não inventa 00:00)", { segunda: { open: "08:00" } }],
    ["aberto sem abertura (não inventa 00:00)", { segunda: { close: "18:00" } }],
    ["fechado com só um horário", { segunda: { open: "08:00", closed: true } }],
    ["fechado com horário inválido", { segunda: { open: "99:00", close: "18:00", closed: true } }],
    ["valor do dia não-objeto", { segunda: "08:00-18:00" }],
    ["closed não-booleano", { segunda: { open: "08:00", close: "18:00", closed: "sim" } }],
  ])("rejeita: %s", (_label, hours) => {
    const result = businessHoursRecordToRows(hours);
    expect(result).toHaveProperty("error");
    expect((result as { error: string }).error).toBeTruthy();
  });

  it.each([null, undefined, [], "segunda", 42])(
    "rejeita registro não-objeto: %s",
    (hours) => {
      expect(businessHoursRecordToRows(hours)).toHaveProperty("error");
    },
  );
});

describe("updateBusinessSchema — horário usa a mesma porta", () => {
  it.each([
    ["25:99", { segunda: { open: "25:99", close: "18:00" } }],
    ["dia desconhecido", { feriado: { open: "08:00", close: "18:00" } }],
    ["abre==fecha aberto", { segunda: { open: "08:00", close: "08:00" } }],
  ])("rejeita %s", (_label, horario_funcionamento) => {
    expect(updateBusinessSchema.safeParse({ horario_funcionamento }).success).toBe(false);
  });

  it("aceita overnight e dia fechado", () => {
    const result = updateBusinessSchema.safeParse({
      horario_funcionamento: {
        sexta: { open: "18:00", close: "02:00" },
        domingo: { open: "00:00", close: "00:00", closed: true },
      },
    });
    expect(result.success).toBe(true);
  });
});
