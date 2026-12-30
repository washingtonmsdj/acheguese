import { describe, expect, it } from "vitest";

import {
  computeOperationalStats,
  slaMinutes,
  splitDeliveriesPage,
} from "../AdminMotoboyOperations.model";

const rows = (...statuses: string[]) => statuses.map((status) => ({ status }));

describe("computeOperationalStats (onda 313A)", () => {
  it("total zero => taxa de falha null, não 0% inventado", () => {
    const stats = computeOperationalStats([]);
    expect(stats.total).toBe(0);
    expect(stats.failureRate).toBeNull();
  });

  it("delivered conta como concluída e driver_arriving como em andamento", () => {
    const stats = computeOperationalStats(
      rows("delivered", "completed", "driver_arriving", "in_delivery"),
    );
    expect(stats.completed).toBe(2);
    expect(stats.active).toBe(2);
    expect(stats.other).toBe(0);
  });

  it("estado desconhecido cai em other e a soma fecha com o total", () => {
    const stats = computeOperationalStats(
      rows(
        "searching_driver",
        "driver_assigned",
        "driver_accepted",
        "pickup_confirmed",
        "failed_delivery",
        "cancelled_by_driver",
        "cancelled_by_passenger",
        "estado_novo",
      ),
    );
    expect(stats.other).toBe(1);
    expect(
      stats.pending +
        stats.active +
        stats.completed +
        stats.failed +
        stats.cancelled +
        stats.other,
    ).toBe(stats.total);
    expect(stats.failureRate).toBe(13); // 1/8 arredondado
  });
});

describe("splitDeliveriesPage (onda 313A)", () => {
  it("detecta truncamento quando vem limit+1 linhas", () => {
    const page = splitDeliveriesPage([1, 2, 3], 2);
    expect(page.visible).toEqual([1, 2]);
    expect(page.truncated).toBe(true);
  });

  it("sem truncamento quando cabe no limite", () => {
    expect(splitDeliveriesPage([1, 2], 2).truncated).toBe(false);
    expect(splitDeliveriesPage([], 2)).toEqual({ visible: [], truncated: false });
  });
});

describe("slaMinutes (onda 313A)", () => {
  it("data inválida => null, nunca NaN", () => {
    expect(slaMinutes("não-é-data")).toBeNull();
  });

  it("calcula minutos decorridos", () => {
    const now = Date.parse("2026-12-18T12:30:00Z");
    expect(slaMinutes("2026-12-18T12:00:00Z", now)).toBe(30);
  });
});
