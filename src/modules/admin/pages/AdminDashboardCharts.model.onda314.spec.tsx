import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ActivityData } from "@/core/admin/services/AdminStatsService";
import { AdminDashboardCharts } from "./AdminDashboardCharts";
import {
  formatActivityDay,
  resolveActivityChartState,
} from "./AdminDashboardCharts.model";

const day = (date: string, overrides: Partial<ActivityData> = {}): ActivityData => ({
  date,
  posts: 1,
  users: 2,
  businesses: 3,
  eventos: 0,
  classificados: 4,
  ...overrides,
});

describe("resolveActivityChartState (onda 314A)", () => {
  it("série vazia é ausência de leitura, não zero atividade", () => {
    expect(resolveActivityChartState([])).toEqual({ status: "empty" });
    render(<AdminDashboardCharts activity={[]} />);
    expect(screen.getAllByText("Sem dados de atividade no período.")).toHaveLength(2);
  });

  it("série ausente é inválida, não vazia", () => {
    expect(resolveActivityChartState(null).status).toBe("invalid");
    expect(resolveActivityChartState(undefined).status).toBe("invalid");
  });

  it("data impossível ou fora do formato invalida a série", () => {
    expect(resolveActivityChartState([day("2026-02-30")]).status).toBe("invalid");
    expect(resolveActivityChartState([day("18/12/2026")]).status).toBe("invalid");
    expect(formatActivityDay("lixo")).toBe("—");
    expect(formatActivityDay("2026-12-18")).toBe("18/12");
  });

  it("contagem negativa, fracionária ou NaN não vira medição", () => {
    expect(resolveActivityChartState([day("2026-12-18", { posts: -1 })]).status).toBe("invalid");
    expect(resolveActivityChartState([day("2026-12-18", { users: 1.5 })]).status).toBe("invalid");
    expect(resolveActivityChartState([day("2026-12-18", { eventos: NaN })]).status).toBe("invalid");
  });

  it("dia duplicado ou buraco entre dias invalida (sem reta inventada)", () => {
    expect(
      resolveActivityChartState([day("2026-12-18"), day("2026-12-18")]).status,
    ).toBe("invalid");
    expect(
      resolveActivityChartState([day("2026-12-16"), day("2026-12-18")]).status,
    ).toBe("invalid");
  });

  it("série válida fora de ordem é ordenada sem mutar a entrada", () => {
    const input = [day("2026-12-18"), day("2026-12-17"), day("2026-12-16")];
    const state = resolveActivityChartState(input);
    expect(state.status).toBe("ready");
    if (state.status === "ready") {
      expect(state.data.map((d) => d.date)).toEqual([
        "2026-12-16",
        "2026-12-17",
        "2026-12-18",
      ]);
    }
    expect(input[0].date).toBe("2026-12-18");
  });

  it("série inválida mostra erro honesto em vez de gráfico", () => {
    render(<AdminDashboardCharts activity={[day("2026-12-18", { posts: -3 })]} />);
    expect(screen.getByText("Dados de atividade indisponíveis")).toBeTruthy();
    expect(screen.queryByText("Cadastros por tipo")).toBeNull();
  });
});
