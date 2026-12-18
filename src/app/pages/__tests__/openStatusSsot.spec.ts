import { afterEach, describe, expect, it, vi } from "vitest";

import type { BusinessHours } from "@/core/business/types";
import { isOpenNow } from "@/core/business/utils/openingHoursHelpers";
import { openStatus, type OpeningHours } from "../nordeste/foodCatalog";

/**
 * Caracterizacao da divergencia fronteira/24h (onda 15, Gastronomia C) e
 * da regra unica SSOT em openingHoursHelpers:
 * [abre, fecha] inclusivo no minuto; 24h = 00:00-23:59; abre == fecha
 * invalido fail-closed. Antes: helper <=/00:00-23:59 x vitrine </00:00-00:00
 * (00:00-00:00, codificacao de dia fechado, lia como 24h na vitrine).
 * A vitrine agora e adaptador de shape e delega ao SSOT; esta spec trava
 * a equivalencia entre as duas superficies.
 */
describe("openStatus (vitrine) x isOpenNow (SSOT)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const cases: Array<{
    label: string;
    vitrine: OpeningHours;
    helper: BusinessHours;
    now: Date;
    open: boolean;
  }> = [
    {
      label: "minuto do fechamento aberto (fronteira inclusiva)",
      vitrine: { 1: [["09:00", "18:00"]] },
      helper: { segunda: { open: "09:00", close: "18:00" } },
      now: new Date(2026, 11, 14, 18, 0), // segunda
      open: true,
    },
    {
      label: "minuto apos o fechamento fechado",
      vitrine: { 1: [["09:00", "18:00"]] },
      helper: { segunda: { open: "09:00", close: "18:00" } },
      now: new Date(2026, 11, 14, 18, 1),
      open: false,
    },
    {
      label: "overnight: minuto do fechamento na madrugada aberto",
      vitrine: { 5: [["18:00", "02:00"]] },
      helper: { sexta: { open: "18:00", close: "02:00" } },
      now: new Date(2026, 11, 12, 2, 0), // sabado
      open: true,
    },
    {
      label: "overnight: minuto apos o fechamento fechado",
      vitrine: { 5: [["18:00", "02:00"]] },
      helper: { sexta: { open: "18:00", close: "02:00" } },
      now: new Date(2026, 11, 12, 2, 1),
      open: false,
    },
    {
      label: "24h canonico 00:00-23:59 aberto as 23:59",
      vitrine: { 1: [["00:00", "23:59"]] },
      helper: { segunda: { open: "00:00", close: "23:59" } },
      now: new Date(2026, 11, 14, 23, 59),
      open: true,
    },
    {
      label: "00:00-00:00 nao e 24h (dia fechado/invalido)",
      vitrine: { 1: [["00:00", "00:00"]] },
      helper: { segunda: { open: "00:00", close: "00:00" } },
      now: new Date(2026, 11, 14, 12, 0),
      open: false,
    },
    {
      label: "faixa igual nao-zero invalida, mesmo no minuto exato",
      vitrine: { 1: [["08:00", "08:00"]] },
      helper: { segunda: { open: "08:00", close: "08:00" } },
      now: new Date(2026, 11, 14, 8, 0),
      open: false,
    },
  ];

  it.each(cases)("$label", ({ vitrine, helper, now, open }) => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    expect(isOpenNow(helper)).toBe(open);
    expect(openStatus(vitrine, now)).toBe(open ? "aberto" : "fechado");
  });
});
