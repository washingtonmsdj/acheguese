import { describe, expect, it } from "vitest";

import {
  deriveRealtimeDashboardState,
  formatDriverRating,
  formatDriverRides,
  formatRealtimeCount,
  formatRealtimeMoney,
  formatRealtimeRate,
  formatRealtimeTime,
} from "../AdminRealtimeDashboard.model";

describe("AdminRealtimeDashboard honesto (onda 330A)", () => {
  it("erro com métrica confirmada mantém dashboard rotulado, não apaga", () => {
    expect(
      deriveRealtimeDashboardState({
        loading: false,
        hasMetrics: true,
        hasError: true,
      }),
    ).toBe("ready-stale");
    expect(
      deriveRealtimeDashboardState({
        loading: true,
        hasMetrics: true,
        hasError: false,
      }),
    ).toBe("ready");
  });

  it("sem leitura é estado explícito, nunca tela em branco", () => {
    expect(
      deriveRealtimeDashboardState({
        loading: false,
        hasMetrics: false,
        hasError: false,
      }),
    ).toBe("empty");
    expect(
      deriveRealtimeDashboardState({
        loading: false,
        hasMetrics: false,
        hasError: true,
      }),
    ).toBe("error");
    expect(
      deriveRealtimeDashboardState({
        loading: true,
        hasMetrics: false,
        hasError: false,
      }),
    ).toBe("loading");
  });

  it("horário inválido/vazio não vira Invalid Date", () => {
    expect(formatRealtimeTime("")).toBe("horário não informado");
    expect(formatRealtimeTime("nao-e-data")).toBe("horário não informado");
    expect(formatRealtimeTime(undefined)).toBe("horário não informado");
    expect(formatRealtimeTime("2026-12-18T15:04:00.000Z")).toMatch(
      /^\d{2}:\d{2}$/,
    );
  });

  it("contagem/taxa impossíveis viram --; zero medido continua zero", () => {
    expect(formatRealtimeCount(0)).toBe("0");
    expect(formatRealtimeCount(12)).toBe("12");
    expect(formatRealtimeCount(-1)).toBe("--");
    expect(formatRealtimeCount(2.5)).toBe("--");
    expect(formatRealtimeCount(Number.NaN)).toBe("--");
    expect(formatRealtimeRate(0)).toBe("0%");
    expect(formatRealtimeRate(100)).toBe("100%");
    expect(formatRealtimeRate(101)).toBe("--");
    expect(formatRealtimeRate(Number.NaN)).toBe("--");
  });

  it("dinheiro impossível não chama o formatador que lança", () => {
    const formatter = (value: number) => {
      if (!Number.isFinite(value)) throw new Error("boom");
      return `R$ ${value}`;
    };
    expect(formatRealtimeMoney(0, formatter)).toBe("R$ 0");
    expect(formatRealtimeMoney(Number.NaN, formatter)).toBe("--");
    expect(formatRealtimeMoney(-5, formatter)).toBe("--");
  });

  it("nota de motorista: 0 é sem avaliação, fora da escala é --", () => {
    expect(formatDriverRating(0)).toBe("sem avaliação");
    expect(formatDriverRating(4.86)).toBe("4.9");
    expect(formatDriverRating(9)).toBe("--");
    expect(formatDriverRating(-1)).toBe("--");
    expect(formatDriverRating(Number.NaN)).toBe("--");
    expect(formatDriverRides(0)).toBe("0 corridas");
    expect(formatDriverRides(-3)).toBe("corridas não informadas");
    expect(formatDriverRides(1.5)).toBe("corridas não informadas");
  });
});
