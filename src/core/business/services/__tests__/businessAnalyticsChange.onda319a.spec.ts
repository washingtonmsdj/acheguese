import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: { getMetrics: vi.fn() },
}));

import { getMetricChange } from "../business-analytics.service";

describe("business analytics change (onda 319A)", () => {
  it("sem base anterior não inventa +100%: variação é ausência declarada", () => {
    expect(getMetricChange(5, 0)).toBeNull();
    expect(getMetricChange(1, 0)).toBeNull();
  });

  it("zero nos dois períodos é 0% provado", () => {
    expect(getMetricChange(0, 0)).toBe(0);
  });

  it("com base anterior calcula a variação real", () => {
    expect(getMetricChange(15, 10)).toBe(50);
    expect(getMetricChange(5, 10)).toBe(-50);
    expect(getMetricChange(0, 10)).toBe(-100);
  });

  it("contador inválido não vira percentual inventado", () => {
    expect(getMetricChange(Number.NaN, 10)).toBeNull();
    expect(getMetricChange(10, Number.POSITIVE_INFINITY)).toBeNull();
    expect(getMetricChange(-1, 10)).toBeNull();
    expect(getMetricChange(10, -1)).toBeNull();
  });
});
