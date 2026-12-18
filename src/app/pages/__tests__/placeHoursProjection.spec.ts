import { afterEach, describe, expect, it, vi } from "vitest";

import type { BusinessHours } from "@/core/business/types";
import { isOpenNow } from "@/core/business/utils/openingHoursHelpers";
import { openStatus, projectPlaceHours } from "../nordeste/foodCatalog";

/**
 * Projecao place.hours (onda 16, Gastronomia C): shape canonico PT
 * {segunda:{open,close,closed}} -> shape da vitrine por dia numerico,
 * sob a regra unica SSOT (onda 15). O shape da vitrine nao tem flag
 * `closed`: dia fechado (00:00-00:00 + closed) tem de ser OMITIDO,
 * nunca projetado como faixa (lia 24h aberto antes da regra unica).
 */
describe("projectPlaceHours", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("maps canonical PT days to numeric days", () => {
    expect(
      projectPlaceHours({
        domingo: { open: "10:00", close: "18:00" },
        segunda: { open: "09:00", close: "18:00" },
        sabado: { open: "09:00", close: "14:00" },
      }),
    ).toEqual({
      0: [["10:00", "18:00"]],
      1: [["09:00", "18:00"]],
      6: [["09:00", "14:00"]],
    });
  });

  it("omits closed days instead of projecting 00:00-00:00 (fail-open regression)", () => {
    const projected = projectPlaceHours({
      domingo: { open: "00:00", close: "00:00", closed: true },
      segunda: { open: "09:00", close: "18:00" },
    });
    expect(projected).toEqual({ 1: [["09:00", "18:00"]] });
    // Domingo 2026-12-20 ao meio-dia: fechado, nunca aberto 24h.
    expect(openStatus(projected, new Date(2026, 11, 20, 12, 0))).toBe("fechado");
    expect(openStatus(projected, new Date(2026, 11, 14, 18, 0))).toBe("aberto");
  });

  it("returns undefined (sem-horario) when nothing valid exists", () => {
    for (const source of [
      undefined,
      null,
      {},
      { domingo: { open: "00:00", close: "00:00", closed: true } },
      { segunda: { open: "09:00", close: "09:00" } },
      { segunda: { open: "lixo", close: "18:00" } },
      { monday: { open: "09:00", close: "18:00" } },
    ] as Array<BusinessHours | undefined | null>) {
      expect(projectPlaceHours(source)).toBeUndefined();
      expect(openStatus(projectPlaceHours(source), new Date(2026, 11, 14, 12, 0))).toBe(
        "sem-horario",
      );
    }
  });

  it("omits non-canonical producer shapes instead of projecting them", () => {
    // Onda 18: produtor futuro (gerador/snapshot) fora do shape
    // canonico nao acende a vitrine nem derruba o catalogo.
    for (const source of [
      { segunda: { open: "09:", close: "18:00" } },
      { segunda: { open: "09:00:00", close: "18:00:00" } },
      { segunda: { open: "9:00", close: "18:00" } },
      { "terça": { open: "09:00", close: "18:00" } },
      { segunda: "09:00-18:00" },
      { segunda: { open: "09:00", close: "18:00", closed: "false" } },
      { segunda: { open: "09:00", close: "18:00", closed: 0 } },
    ] as unknown as BusinessHours[]) {
      expect(projectPlaceHours(source)).toBeUndefined();
      expect(
        openStatus(projectPlaceHours(source), new Date(2026, 11, 14, 12, 0)),
      ).toBe("sem-horario");
    }
  });

  it("preserves overnight and the inclusive closing minute", () => {
    const projected = projectPlaceHours({
      sexta: { open: "18:00", close: "02:00" },
    });
    expect(projected).toEqual({ 5: [["18:00", "02:00"]] });
    expect(openStatus(projected, new Date(2026, 11, 18, 18, 0))).toBe("aberto");
    expect(openStatus(projected, new Date(2026, 11, 19, 1, 0))).toBe("aberto");
    expect(openStatus(projected, new Date(2026, 11, 19, 2, 0))).toBe("aberto");
    expect(openStatus(projected, new Date(2026, 11, 19, 2, 1))).toBe("fechado");
  });

  it("preserves canonical 24h 00:00-23:59 open at every minute", () => {
    const projected = projectPlaceHours({
      segunda: { open: "00:00", close: "23:59" },
    });
    expect(projected).toEqual({ 1: [["00:00", "23:59"]] });
    for (const [h, m] of [[0, 0], [12, 0], [23, 59]] as const) {
      expect(openStatus(projected, new Date(2026, 11, 14, h, m))).toBe("aberto");
    }
  });

  it("projected vitrine agrees with the SSOT helper on the same source", () => {
    const source: BusinessHours = {
      sexta: { open: "18:00", close: "02:00" },
      domingo: { open: "00:00", close: "00:00", closed: true },
      segunda: { open: "00:00", close: "23:59" },
    };
    const projected = projectPlaceHours(source);
    vi.useFakeTimers();
    for (const now of [
      new Date(2026, 11, 19, 1, 0), // sabado, cauda overnight
      new Date(2026, 11, 20, 12, 0), // domingo fechado
      new Date(2026, 11, 14, 23, 59), // segunda 24h
      new Date(2026, 11, 15, 0, 0), // terca sem faixa
    ]) {
      vi.setSystemTime(now);
      expect(openStatus(projected, now) === "aberto").toBe(isOpenNow(source));
    }
  });
});
