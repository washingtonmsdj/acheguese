import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminCommunityAlertsAnalytics } from "../AdminCommunityAlertsAnalytics";
import { AdminCommunityAlertsStats } from "../AdminCommunityAlertsStats";
import {
  resolveAlertStatsState,
  resolveCategoryStatsState,
  resolveTopReportedState,
} from "../AdminCommunityAlertsMetrics.model";
import type { AlertAdminItem } from "../AdminCommunityAlerts.types";

const validStats = {
  total: 10,
  active: 6,
  underReview: 2,
  totalReports: 25,
  avgReportsPerAlert: 2.5,
};

function alert(overrides: Partial<AlertAdminItem>): AlertAdminItem {
  return {
    id: "a1",
    category: "assalto_em_andamento",
    neighborhood_display: "Centro",
    city: "Salvador",
    description: "x",
    status: "ativo",
    report_count: 3,
    created_at: "2026-12-18T00:00:00Z",
    ...overrides,
  };
}

describe("resolveAlertStatsState (onda315)", () => {
  it("ausente ou parcial e sem medicao, nunca zero", () => {
    expect(resolveAlertStatsState(undefined).kind).toBe("unavailable");
    expect(resolveAlertStatsState(null).kind).toBe("unavailable");
    expect(resolveAlertStatsState({ total: 10 }).kind).toBe("unavailable");
  });

  it("zero confirmado e media sem denominador e null", () => {
    const state = resolveAlertStatsState({
      total: 0,
      active: 0,
      underReview: 0,
      totalReports: 0,
      avgReportsPerAlert: 0,
    });
    expect(state).toMatchObject({ kind: "ready", total: 0, avgReportsPerAlert: null });
  });

  it("contadores impossiveis sao invalidos", () => {
    expect(resolveAlertStatsState({ ...validStats, total: -1 }).kind).toBe("invalid");
    expect(resolveAlertStatsState({ ...validStats, active: 6.5 }).kind).toBe("invalid");
    expect(resolveAlertStatsState({ ...validStats, active: 11 }).kind).toBe("invalid");
    expect(resolveAlertStatsState({ ...validStats, underReview: 11 }).kind).toBe("invalid");
    expect(
      resolveAlertStatsState({
        total: 0,
        active: 0,
        underReview: 0,
        totalReports: 1,
        avgReportsPerAlert: 0,
      }).kind,
    ).toBe("invalid");
  });

  it("media divergente dos contadores e invalida; valida e derivada", () => {
    expect(
      resolveAlertStatsState({ ...validStats, avgReportsPerAlert: 9 }).kind,
    ).toBe("invalid");
    expect(
      resolveAlertStatsState({ ...validStats, avgReportsPerAlert: Number.NaN }).kind,
    ).toBe("invalid");
    expect(resolveAlertStatsState(validStats)).toMatchObject({
      kind: "ready",
      avgReportsPerAlert: 2.5,
    });
  });
});

describe("resolveTopReportedState (onda315)", () => {
  it("ausente e sem medicao; vazio confirmado e empty", () => {
    expect(resolveTopReportedState(undefined).kind).toBe("unavailable");
    expect(resolveTopReportedState([]).kind).toBe("empty");
  });

  it("ranking ordena por reports sem mutar a entrada", () => {
    const input = [
      alert({ id: "a1", report_count: 2 }),
      alert({ id: "a2", report_count: 9 }),
    ];
    const state = resolveTopReportedState(input);
    expect(state.kind).toBe("ready");
    if (state.kind === "ready") {
      expect(state.alerts.map((item) => item.id)).toEqual(["a2", "a1"]);
    }
    expect(input.map((item) => item.id)).toEqual(["a1", "a2"]);
  });

  it("duplicado, categoria desconhecida e contagem invalida sao invalidos", () => {
    expect(resolveTopReportedState([alert({}), alert({})]).kind).toBe("invalid");
    expect(
      resolveTopReportedState([
        alert({ category: "desconhecida" as AlertAdminItem["category"] }),
      ]).kind,
    ).toBe("invalid");
    expect(resolveTopReportedState([alert({ report_count: 0 })]).kind).toBe("invalid");
    expect(resolveTopReportedState([alert({ report_count: -2 })]).kind).toBe("invalid");
    expect(resolveTopReportedState([alert({ id: " " })]).kind).toBe("invalid");
  });
});

describe("resolveCategoryStatsState (onda315)", () => {
  it("ausente e sem medicao; vazio confirmado e empty", () => {
    expect(resolveCategoryStatsState(undefined).kind).toBe("unavailable");
    expect(resolveCategoryStatsState({}).kind).toBe("empty");
  });

  it("ordena por contagem e mantem zero medido", () => {
    const state = resolveCategoryStatsState({
      risco_na_via: 0,
      assalto_em_andamento: 4,
    });
    expect(state.kind).toBe("ready");
    if (state.kind === "ready") {
      expect(state.entries.map((entry) => entry.count)).toEqual([4, 0]);
    }
  });

  it("categoria desconhecida ou contagem invalida e invalida", () => {
    expect(
      resolveCategoryStatsState({ desconhecida: 1 } as never).kind,
    ).toBe("invalid");
    expect(resolveCategoryStatsState({ risco_na_via: -1 }).kind).toBe("invalid");
    expect(resolveCategoryStatsState({ risco_na_via: 1.5 }).kind).toBe("invalid");
  });
});

describe("componentes (onda315)", () => {
  it("stats sem medicao mostra --, nao zeros", () => {
    const html = renderToStaticMarkup(createElement(AdminCommunityAlertsStats));
    expect(html).toContain("--");
    expect(html).toContain("Sem medicao disponivel");
    expect(html).not.toContain(">0<");
  });

  it("stats invalida mostra erro, nao numero", () => {
    const html = renderToStaticMarkup(
      createElement(AdminCommunityAlertsStats, {
        stats: { ...validStats, active: 99 },
      }),
    );
    expect(html).toContain("Estatisticas de alertas indisponiveis");
  });

  it("analytics sem medicao nao afirma vazio", () => {
    const html = renderToStaticMarkup(
      createElement(AdminCommunityAlertsAnalytics),
    );
    expect(html).toContain("Sem medicao disponivel");
    expect(html).not.toContain("Nenhum alerta reportado");
    expect(html).not.toContain("undefined");
  });

  it("analytics vazia confirmada afirma vazio", () => {
    const html = renderToStaticMarkup(
      createElement(AdminCommunityAlertsAnalytics, {
        topReported: [],
        categoryStats: {},
      }),
    );
    expect(html).toContain("Nenhum alerta reportado");
    expect(html).toContain("Nenhum dado disponivel");
  });
});
