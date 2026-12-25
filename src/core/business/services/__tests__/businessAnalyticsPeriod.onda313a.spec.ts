import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getMetrics = vi.fn();

vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: {
    getMetrics: (...args: unknown[]) => getMetrics(...args),
  },
}));

import { getBusinessAnalyticsSummary } from "../business-analytics.service";

function ranges(): Array<[string, string]> {
  return getMetrics.mock.calls.map((call) => [call[2] as string, call[3] as string]);
}

describe("business analytics period ranges (onda 313A)", () => {
  beforeEach(() => {
    getMetrics.mockReset();
    getMetrics.mockResolvedValue({
      data: {
        total_views: 0,
        clicks_whatsapp: 0,
        clicks_phone: 0,
        clicks_directions: 0,
        favorites_added: 0,
        shares: 0,
      },
      error: null,
    });
    vi.useFakeTimers();
    // 22h30 local: em America/Sao_Paulo o relógio UTC já virou o dia.
    vi.setSystemTime(new Date(2026, 11, 18, 22, 30, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("semana: 7 dias corridos locais, anterior sem sobreposição", async () => {
    await getBusinessAnalyticsSummary("biz-1", "week");
    expect(ranges()).toEqual([
      ["2026-12-12", "2026-12-18"],
      ["2026-12-05", "2026-12-11"],
    ]);
  });

  it("mês: 30 dias corridos locais, anterior sem sobreposição", async () => {
    await getBusinessAnalyticsSummary("biz-1", "month");
    expect(ranges()).toEqual([
      ["2026-11-19", "2026-12-18"],
      ["2026-10-20", "2026-11-18"],
    ]);
  });

  it("ano: 12 meses locais, anterior sem sobreposição", async () => {
    await getBusinessAnalyticsSummary("biz-1", "year");
    expect(ranges()).toEqual([
      ["2025-12-19", "2026-12-18"],
      ["2024-12-19", "2025-12-18"],
    ]);
  });

  it("hoje: só o dia local corrente, anterior é ontem", async () => {
    await getBusinessAnalyticsSummary("biz-1", "today");
    expect(ranges()).toEqual([
      ["2026-12-18", "2026-12-18"],
      ["2026-12-17", "2026-12-17"],
    ]);
  });
});
