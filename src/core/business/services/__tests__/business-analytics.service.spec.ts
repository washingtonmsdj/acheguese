import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnalyticsService } from "@/core/analytics/AnalyticsService";
import {
  getBusinessAnalyticsPeriodRange,
  getBusinessAnalyticsSummary,
  getMetricChange,
} from "@/core/business/services/business-analytics.service";

vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: { getMetrics: vi.fn() },
}));

const getMetricsMock = vi.mocked(AnalyticsService.getMetrics);

function metricsRow(totalViews: number) {
  return {
    data: {
      total_views: totalViews,
      unique_views: 0,
      qr_scans: 0,
      unique_qr_scans: 0,
      orders_started: 0,
      orders_completed: 0,
      orders_cancelled: 0,
      total_order_value: 0,
      deliveries_requested: 0,
      deliveries_completed: 0,
      total_delivery_fees: 0,
      clicks_phone: 1,
      clicks_whatsapp: 2,
      clicks_directions: 3,
      shares: 4,
      favorites_added: 5,
      favorites_removed: 0,
      conversion_rate: 0,
    },
    error: null,
  };
}

describe("getBusinessAnalyticsPeriodRange (onda 283A empresas)", () => {
  // 00:30 local: a data UTC já é o dia seguinte em fusos a leste e o
  // mesmo dia em UTC-3 — a janela tem de seguir o calendário local.
  const reference = new Date(2026, 11, 18, 0, 30);

  it("7 dias tem exatamente 7 dias e a janela anterior não compartilha a fronteira", () => {
    expect(getBusinessAnalyticsPeriodRange("week", reference)).toEqual({
      start: "2026-12-12",
      end: "2026-12-18",
      previousStart: "2026-12-05",
      previousEnd: "2026-12-11",
    });
  });

  it("30 dias tem exatamente 30 dias, anterior contígua sem sobreposição", () => {
    expect(getBusinessAnalyticsPeriodRange("month", reference)).toEqual({
      start: "2026-11-19",
      end: "2026-12-18",
      previousStart: "2026-10-20",
      previousEnd: "2026-11-18",
    });
  });

  it("hoje compara com ontem, um dia cada", () => {
    expect(getBusinessAnalyticsPeriodRange("today", reference)).toEqual({
      start: "2026-12-18",
      end: "2026-12-18",
      previousStart: "2026-12-17",
      previousEnd: "2026-12-17",
    });
  });

  it("12 meses são meses de calendário terminando hoje", () => {
    expect(getBusinessAnalyticsPeriodRange("year", reference)).toEqual({
      start: "2025-12-19",
      end: "2026-12-18",
      previousStart: "2024-12-19",
      previousEnd: "2025-12-18",
    });
  });

  it("ano bissexto: 29/02 fecha 12 meses sem buraco nem dia duplicado", () => {
    expect(
      getBusinessAnalyticsPeriodRange("year", new Date(2024, 1, 29, 12)),
    ).toEqual({
      start: "2023-03-01",
      end: "2024-02-29",
      previousStart: "2022-03-01",
      previousEnd: "2023-02-28",
    });
  });
});

describe("getMetricChange (onda 283A empresas)", () => {
  it("anterior zerado não inventa +100%: sem base de comparação", () => {
    expect(getMetricChange(5, 0)).toBeNull();
    // Zero nos dois períodos é 0% provado (onda 319A): nada mudou.
    expect(getMetricChange(0, 0)).toBe(0);
  });

  it("com base real, a variação é a conta exata", () => {
    expect(getMetricChange(15, 10)).toBe(50);
    expect(getMetricChange(5, 10)).toBe(-50);
    expect(getMetricChange(10, 10)).toBe(0);
    expect(getMetricChange(0, 10)).toBe(-100);
  });

  it("valor inválido não vira percentual", () => {
    expect(getMetricChange(Number.NaN, 10)).toBeNull();
    expect(getMetricChange(10, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("getBusinessAnalyticsSummary (onda 283A empresas)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 0, 30));
    getMetricsMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("consulta as duas janelas exatas e mapeia os contadores", async () => {
    getMetricsMock.mockImplementation(async (_type, _id, dateFrom) =>
      metricsRow(dateFrom === "2026-12-12" ? 70 : 35),
    );

    const summary = await getBusinessAnalyticsSummary("business-1", "week");

    expect(getMetricsMock).toHaveBeenCalledWith(
      "business",
      "business-1",
      "2026-12-12",
      "2026-12-18",
    );
    expect(getMetricsMock).toHaveBeenCalledWith(
      "business",
      "business-1",
      "2026-12-05",
      "2026-12-11",
    );
    expect(summary.views).toBe(70);
    expect(summary.previous.views).toBe(35);
    expect(summary.whatsappClicks).toBe(2);
  });

  it("erro de leitura lança — nunca vira métrica zerada", async () => {
    getMetricsMock.mockResolvedValue({ data: null, error: "rpc indisponível" });

    await expect(
      getBusinessAnalyticsSummary("business-1", "week"),
    ).rejects.toThrow("rpc indisponível");
  });
});
