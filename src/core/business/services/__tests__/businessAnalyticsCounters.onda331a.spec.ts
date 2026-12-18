import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getMetrics: vi.fn(),
}));

vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: { getMetrics: mocks.getMetrics },
}));

import { getBusinessAnalyticsSummary } from "../business-analytics.service";

const validMetrics = {
  total_views: 12,
  clicks_whatsapp: 3,
  clicks_phone: 2,
  clicks_directions: 1,
  favorites_added: 4,
  shares: 5,
};

describe("getBusinessAnalyticsSummary — contadores provados (onda331a)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resposta nula sem erro não vira zero inventado", async () => {
    mocks.getMetrics.mockResolvedValue({ data: null, error: null });

    await expect(getBusinessAnalyticsSummary("business-1", "month")).rejects.toThrow(
      /métricas/i,
    );
  });

  it.each([
    ["ausente", undefined],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["negativo", -1],
    ["fracionário", 1.5],
    ["texto", "12"],
  ])("contador %s não é exibido como número provado", async (_label, value) => {
    mocks.getMetrics.mockResolvedValue({
      data: { ...validMetrics, total_views: value },
      error: null,
    });

    await expect(getBusinessAnalyticsSummary("business-1", "month")).rejects.toThrow(
      /métricas/i,
    );
  });

  it("zero provado continua zero (sem interações reais)", async () => {
    mocks.getMetrics.mockResolvedValue({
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

    await expect(getBusinessAnalyticsSummary("business-1", "month")).resolves.toEqual({
      views: 0,
      whatsappClicks: 0,
      phoneClicks: 0,
      routeClicks: 0,
      favorites: 0,
      shares: 0,
      previous: {
        views: 0,
        whatsappClicks: 0,
        phoneClicks: 0,
        routeClicks: 0,
        favorites: 0,
        shares: 0,
      },
    });
  });

  it("contadores válidos são mapeados sem alteração", async () => {
    mocks.getMetrics.mockResolvedValue({ data: validMetrics, error: null });

    const summary = await getBusinessAnalyticsSummary("business-1", "week");

    expect(summary.views).toBe(12);
    expect(summary.whatsappClicks).toBe(3);
    expect(summary.previous.shares).toBe(5);
  });
});
