import { beforeEach, describe, expect, it } from "vitest";

// Admin onda 7: as series de metricas do admin mentiam pelo mesmo
// desenho das ondas 6/6b — numeros derivados de uma janela retida
// com teto silencioso.
// - analytics.ts: getSessionStats derivava totalEvents e
//   eventsByCategory do array `events`, cortado em 500 com shift().
//   Depois de 500 eventos, o "Total de Eventos" congelava em 500 e
//   as categorias somavam no maximo 500, enquanto o contador real da
//   sessao (session.events) seguia crescendo.
// - performance.ts: getReport derivava avgRenderTime, avgNetworkTime
//   e totalInteractions do array `metrics`, cortado em 1000 com
//   shift(). A media exibida era a da janela retida, nao a da sessao.
// A correcao mantem contadores cumulativos na escrita (trackEvent /
// addMetric); os arrays retidos seguem existindo so como amostra
// (export / slowestOperations).

import { analytics } from "../analytics";
import { performanceMonitor } from "../performance";

// addMetric e privado por desenho; a spec dirige o caminho real de
// escrita (inclusive a eviccao FIFO) por ele, porque startMeasure
// usa o relogio real e nao permite valores controlados.
const pushMetric = (
  name: string,
  value: number,
  category: "render" | "network" | "interaction" | "custom",
) => {
  (
    performanceMonitor as unknown as {
      addMetric: (m: {
        name: string;
        value: number;
        timestamp: number;
        category: string;
      }) => void;
    }
  ).addMetric({ name, value, timestamp: Date.now(), category });
};

describe("analytics — totais da sessao alem do teto retido (onda 7)", () => {
  beforeEach(() => {
    analytics.clear();
  });

  it("totalEvents e o contador real da sessao, nao o tamanho do array retido", () => {
    for (let i = 0; i < 300; i++) analytics.trackUserAction(`a${i}`);
    for (let i = 0; i < 220; i++) analytics.trackPageView(`p${i}`);

    const stats = analytics.getSessionStats();
    expect(stats.session.events).toBe(520);
    expect(stats.totalEvents).toBe(520);
  });

  it("eventsByCategory soma o total real mesmo apos a eviccao", () => {
    for (let i = 0; i < 300; i++) analytics.trackUserAction(`a${i}`);
    for (let i = 0; i < 220; i++) analytics.trackPageView(`p${i}`);

    const stats = analytics.getSessionStats();
    expect(stats.eventsByCategory.user_action).toBe(300);
    expect(stats.eventsByCategory.page_view).toBe(220);
    const sum = Object.values(stats.eventsByCategory).reduce(
      (acc, n) => acc + n,
      0,
    );
    expect(sum).toBe(stats.totalEvents);
  });

  it("o array exportado segue sendo a amostra retida (500), sem fingir o total", () => {
    for (let i = 0; i < 520; i++) analytics.trackUserAction(`a${i}`);

    const parsed = JSON.parse(analytics.exportEvents()) as {
      events: unknown[];
      stats: { totalEvents: number };
    };
    expect(parsed.events).toHaveLength(500);
    expect(parsed.stats.totalEvents).toBe(520);
  });

  it("clear() zera tambem os contadores cumulativos", () => {
    for (let i = 0; i < 10; i++) analytics.trackUserAction(`a${i}`);
    analytics.clear();
    const stats = analytics.getSessionStats();
    expect(stats.totalEvents).toBe(0);
    expect(stats.eventsByCategory).toEqual({});
  });
});

describe("performance — medias e interacoes alem da janela retida (onda 7)", () => {
  beforeEach(() => {
    performanceMonitor.clear();
  });

  it("avgRenderTime e a media de todas as medicoes, nao so das retidas", () => {
    for (let i = 0; i < 600; i++) pushMetric("render:A", 100, "custom");
    for (let i = 0; i < 600; i++) pushMetric("render:B", 300, "custom");

    // 1200 medicoes, teto retido de 1000: a janela guarda 400x100 +
    // 600x300 (media 220); a media real da sessao e 200.
    const report = performanceMonitor.getReport();
    expect(report.metrics).toHaveLength(1000);
    expect(report.summary.avgRenderTime).toBe(200);
  });

  it("totalInteractions conta todas as interacoes, nao so as retidas", () => {
    for (let i = 0; i < 1200; i++) pushMetric("interaction:x", 1, "custom");

    const report = performanceMonitor.getReport();
    expect(report.summary.totalInteractions).toBe(1200);
  });

  it("avgNetworkTime idem, e clear() zera os acumulados", () => {
    for (let i = 0; i < 1100; i++) pushMetric("network:A", 50, "custom");
    expect(performanceMonitor.getReport().summary.avgNetworkTime).toBe(50);

    performanceMonitor.clear();
    const report = performanceMonitor.getReport();
    expect(report.summary.avgNetworkTime).toBe(0);
    expect(report.summary.totalInteractions).toBe(0);
  });
});
