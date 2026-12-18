import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("recharts", () => ({
  Area: () => null,
  AreaChart: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Bar: () => null,
  BarChart: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  CartesianGrid: () => null,
  Cell: () => null,
  Pie: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  ResponsiveContainer: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Legend: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

import { AdminMobilityCharts } from "../AdminMobilityCharts";
import { AdminMobilitySidebar } from "../AdminMobilitySidebar";
import {
  formatAnalyticsCurrency,
  formatAnalyticsDate,
} from "../AdminMobilityAnalytics.formatters";
import {
  resolveDailyDataState,
  resolveDriverStatusState,
  resolveRideDistributionState,
  resolveTopDriversState,
} from "../AdminMobilityAnalytics.model";
import type { DailyData, MobilidadeStats } from "../AdminMobilityAnalytics.types";

const day = (overrides: Partial<DailyData> = {}): DailyData => ({
  date: "2026-12-16",
  ridesCreated: 3,
  completedValue: 50.5,
  completed: 2,
  cancelled: 1,
  ...overrides,
});

const stats = (overrides: Partial<MobilidadeStats> = {}): MobilidadeStats => ({
  totalRides: 0,
  openRides: 0,
  preAcceptRides: 0,
  driverOwnedOpenRides: 0,
  resolvedRides: 0,
  completedRides: 0,
  cancelledRides: 0,
  failedRides: 0,
  expiredRides: 0,
  totalDrivers: 3,
  verifiedDrivers: 2,
  unverifiedDrivers: 1,
  completedValue: 0,
  avgRating: 0,
  verificationRate: 0,
  completionRate: 0,
  cancellationRate: 0,
  ...overrides,
});

describe("onda 318 — gráficos/sidebar de Analytics Mobilidade honestos", () => {
  it("série diária vazia é vazio confirmado, não gráfico em branco", () => {
    expect(resolveDailyDataState([])).toEqual({ status: "empty" });
    render(<AdminMobilityCharts dailyData={[]} />);
    expect(screen.getAllByText("Sem dados diários no período.")).toHaveLength(2);
  });

  it("série válida é ordenada sem mutar a entrada", () => {
    const input = [day({ date: "2026-12-17" }), day()];
    const state = resolveDailyDataState(input);
    expect(state.status).toBe("ready");
    if (state.status === "ready") {
      expect(state.data.map((entry) => entry.date)).toEqual(["2026-12-16", "2026-12-17"]);
    }
    expect(input[0].date).toBe("2026-12-17");
  });

  it.each([
    ["data inexistente", [day({ date: "2026-02-30" })]],
    ["data fora do formato", [day({ date: "16/12/2026" })]],
    ["dia duplicado", [day(), day()]],
    ["dia faltando", [day(), day({ date: "2026-12-18" })]],
    ["contagem negativa", [day({ completed: -1 })]],
    ["contagem fracionária", [day({ cancelled: 0.5 })]],
    ["valor NaN", [day({ completedValue: Number.NaN })]],
    ["valor negativo", [day({ completedValue: -10 })]],
    ["fração de centavo", [day({ completedValue: 10.001 })]],
    ["valor sem conclusão", [day({ completed: 0, completedValue: 10 })]],
  ])("série com %s é inválida, não plotada", (_label, input) => {
    expect(resolveDailyDataState(input).status).toBe("invalid");
  });

  it("série inválida renderiza erro com motivo, sem gráfico", () => {
    render(<AdminMobilityCharts dailyData={[day({ completed: -1 })]} />);
    expect(screen.getByText("Dados diários indisponíveis")).toBeTruthy();
    expect(screen.getByText(/contagem impossível/)).toBeTruthy();
  });

  it("formatadores nunca inventam data nem moeda", () => {
    expect(formatAnalyticsDate("2026-12-16")).toBe("16/12");
    expect(formatAnalyticsDate("lixo")).toBe("Data indisponível");
    expect(formatAnalyticsDate("2026-02-30")).toBe("Data indisponível");
    expect(formatAnalyticsCurrency(50.5)).toContain("50,50");
    expect(formatAnalyticsCurrency(Number.NaN)).toBe("Valor indisponível");
    expect(formatAnalyticsCurrency(-1)).toBe("Valor indisponível");
    expect(formatAnalyticsCurrency(1.001)).toBe("Valor indisponível");
  });

  it("distribuição: vazia é sem corridas; fatia impossível é inválida", () => {
    expect(resolveRideDistributionState([])).toEqual({ status: "empty" });
    expect(resolveRideDistributionState([{ name: "Abertas", value: 0 }]).status).toBe("invalid");
    expect(resolveRideDistributionState([{ name: "Abertas", value: 1.5 }]).status).toBe("invalid");
    expect(
      resolveRideDistributionState([
        { name: "Abertas", value: 1 },
        { name: "Abertas", value: 2 },
      ]).status,
    ).toBe("invalid");
    expect(resolveRideDistributionState([{ name: " ", value: 1 }]).status).toBe("invalid");
    expect(resolveRideDistributionState([{ name: "Abertas", value: 2 }]).status).toBe("ready");
  });

  it("ranking ordena por conclusões sem mutar; impossível é inválido", () => {
    const input = [
      { driver: { id: "b", name: "Bia" }, count: 2, completedValue: 40 },
      { driver: { id: "a", name: "Ana" }, count: 5, completedValue: 90 },
    ];
    const state = resolveTopDriversState(input);
    expect(state.status).toBe("ready");
    if (state.status === "ready") {
      expect(state.data.map((item) => item.driver.id)).toEqual(["a", "b"]);
    }
    expect(input[0].driver.id).toBe("b");
    expect(resolveTopDriversState([])).toEqual({ status: "empty" });
    expect(
      resolveTopDriversState([{ driver: { id: "a" }, count: 0, completedValue: 0 }]).status,
    ).toBe("invalid");
    expect(
      resolveTopDriversState([
        { driver: { id: "a" }, count: 1, completedValue: 10 },
        { driver: { id: "a" }, count: 1, completedValue: 10 },
      ]).status,
    ).toBe("invalid");
    expect(
      resolveTopDriversState([
        { driver: { id: "a" }, count: 1, completedValue: Number.NaN },
      ]).status,
    ).toBe("invalid");
  });

  it("verificação precisa fechar com o total", () => {
    expect(resolveDriverStatusState(stats()).status).toBe("ready");
    expect(
      resolveDriverStatusState(stats({ verifiedDrivers: 0, unverifiedDrivers: 0, totalDrivers: 0 }))
        .status,
    ).toBe("ready");
    expect(resolveDriverStatusState(stats({ totalDrivers: 99 })).status).toBe("invalid");
    expect(resolveDriverStatusState(stats({ verifiedDrivers: -1 })).status).toBe("invalid");
    expect(resolveDriverStatusState(null)).toEqual({ status: "empty" });
  });

  it("sidebar vazia confirma ausência por card, sem 'Sem dados' ambíguo", () => {
    render(<AdminMobilitySidebar rideDistribution={[]} stats={stats()} topDrivers={[]} />);
    expect(screen.getByText("Sem corridas no período.")).toBeTruthy();
    expect(screen.getByText("Sem conclusões no período.")).toBeTruthy();
    expect(screen.queryByText("Sem dados")).toBeNull();
  });

  it("sidebar com ranking desordenado exibe #1 correto e valor formatado", () => {
    render(
      <AdminMobilitySidebar
        rideDistribution={[{ name: "Concluídas", value: 7 }]}
        stats={stats()}
        topDrivers={[
          { driver: { id: "b", name: "Bia" }, count: 2, completedValue: 40 },
          { driver: { id: "a", name: "Ana" }, count: 5, completedValue: 90.5 },
        ]}
      />,
    );
    expect(screen.getByText("#1").parentElement?.textContent).toContain("Ana");
    expect(screen.getByText(/90,50/)).toBeTruthy();
    expect(screen.getByText("Concluídas: 7")).toBeTruthy();
  });

  it("sidebar com total divergente mostra erro em vez de números que não fecham", () => {
    render(
      <AdminMobilitySidebar
        rideDistribution={[]}
        stats={stats({ totalDrivers: 99 })}
        topDrivers={[]}
      />,
    );
    expect(screen.getByText("Verificação indisponível")).toBeTruthy();
    expect(screen.queryByText("99")).toBeNull();
  });
});
