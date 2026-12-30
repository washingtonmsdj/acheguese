import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DriverOperationalMetrics } from "../DriverOperationalMetrics";
import { buildDriverOperationalMetrics } from "../DriverOperationalMetrics.model";
import type { DriverOperationalMetricRow } from "../DriverOperationalMetrics.model";

function driver(
  overrides: Partial<DriverOperationalMetricRow> = {},
): DriverOperationalMetricRow {
  return {
    id: "d1",
    name: "Ana",
    total_rides: 10,
    rating: 4.5,
    is_online: true,
    ...overrides,
  };
}

describe("DriverOperationalMetrics honesto (onda 322)", () => {
  it("leitura vazia nao vira cards zerados", () => {
    render(<DriverOperationalMetrics drivers={[]} />);
    expect(screen.getByText(/Nenhum motorista na leitura atual/)).toBeTruthy();
    expect(screen.queryByText("Motoristas cadastrados")).toBeNull();
  });

  it("nota impossivel nao e exibida como medicao", () => {
    render(<DriverOperationalMetrics drivers={[driver({ rating: 9 })]} />);
    expect(screen.getByText(/fora da escala/)).toBeTruthy();
    expect(screen.queryByText("9.0")).toBeNull();
  });

  it("corridas negativas/fracionarias nao sao clampadas em silencio", () => {
    expect(buildDriverOperationalMetrics([driver({ total_rides: -3 })]).status).toBe(
      "invalid",
    );
    expect(buildDriverOperationalMetrics([driver({ total_rides: 2.5 })]).status).toBe(
      "invalid",
    );
    expect(
      buildDriverOperationalMetrics([driver({ total_rides: Number.NaN })]).status,
    ).toBe("invalid");
  });

  it("motorista duplicado nao conta duas vezes", () => {
    expect(buildDriverOperationalMetrics([driver(), driver()]).status).toBe("invalid");
  });

  it("sem avaliacao registrada a media e null (N/A), nunca zero inventado", () => {
    const model = buildDriverOperationalMetrics([
      driver({ rating: 0 }),
      driver({ id: "d2", rating: 0, is_online: false }),
    ]);
    expect(model).toMatchObject({
      status: "ready",
      registered: 2,
      online: 1,
      totalRides: 20,
      averageRating: null,
      topRated: [],
    });
  });

  it("leitura valida deriva cards e ranking sem mutar a entrada", () => {
    const input = [
      driver({ id: "d2", name: "Beto", rating: 5, total_rides: 6 }),
      driver({ id: "d1", name: "Ana", rating: 4, total_rides: 20 }),
      driver({ id: "d3", name: "Cida", rating: 0, total_rides: 3, is_online: false }),
    ];
    const model = buildDriverOperationalMetrics(input);
    expect(model).toMatchObject({
      status: "ready",
      registered: 3,
      online: 2,
      totalRides: 29,
      averageRating: 4.5,
    });
    if (model.status === "ready") {
      expect(model.topRated.map((d) => d.id)).toEqual(["d2", "d1"]);
    }
    expect(input.map((d) => d.id)).toEqual(["d2", "d1", "d3"]);
  });
});
