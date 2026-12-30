import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminCommunityIssuesAnalytics } from "../AdminCommunityIssuesAnalytics";
import { AdminCommunityIssuesStats } from "../AdminCommunityIssuesStats";
import {
  resolveCategoryStatsState,
  resolveIssueStatsState,
  resolveResolutionRateState,
  resolveTopSupportedState,
} from "../AdminCommunityIssuesMetrics.model";
import type { IssueAdminItem } from "../AdminCommunityIssues.types";

const issue = (id: string, support_count?: number): IssueAdminItem => ({
  id,
  title: `Issue ${id}`,
  description: "",
  category: "outro",
  neighborhood_display: "Centro",
  city: "Salvador",
  status: "aberto",
  priority: "media",
  support_count,
  report_count: 0,
  created_at: "2026-12-18T00:00:00Z",
});

describe("onda316 admin-painel community-issues metrics", () => {
  it("ausente/parcial nao vira zero", () => {
    expect(resolveIssueStatsState(undefined).kind).toBe("unavailable");
    expect(resolveIssueStatsState({ total: 3 }).kind).toBe("unavailable");
    const html = renderToStaticMarkup(createElement(AdminCommunityIssuesStats, {}));
    expect(html).toContain("--");
    expect(html).toContain("Sem medicao disponivel");
    expect(html).not.toContain(">0<");
  });

  it("zero confirmado e ready", () => {
    const s = { total: 0, aberto: 0, em_andamento: 0, resolvido: 0, underReview: 0 };
    expect(resolveIssueStatsState(s).kind).toBe("ready");
    const html = renderToStaticMarkup(
      createElement(AdminCommunityIssuesStats, { stats: s }),
    );
    expect(html).toContain(">0<");
  });

  it("impossiveis sao invalid", () => {
    const base = { total: 10, aberto: 2, em_andamento: 1, resolvido: 3, underReview: 1 };
    expect(resolveIssueStatsState({ ...base, aberto: -1 }).kind).toBe("invalid");
    expect(resolveIssueStatsState({ ...base, total: 2.5 }).kind).toBe("invalid");
    expect(resolveIssueStatsState({ ...base, underReview: 11 }).kind).toBe("invalid");
    // baldes disjuntos somando acima do total
    expect(
      resolveIssueStatsState({ ...base, aberto: 6, em_andamento: 5 }).kind,
    ).toBe("invalid");
    expect(resolveIssueStatsState(base).kind).toBe("ready");
  });

  it("taxa: sem denominador nao e 0%, divergente e invalid", () => {
    expect(resolveResolutionRateState(undefined).kind).toBe("unavailable");
    expect(resolveResolutionRateState({ rate: 0, resolved: 0, total: 0 }).kind).toBe("empty");
    expect(resolveResolutionRateState({ rate: 50, resolved: 0, total: 0 }).kind).toBe("invalid");
    expect(resolveResolutionRateState({ rate: 90, resolved: 1, total: 4 }).kind).toBe("invalid");
    expect(resolveResolutionRateState({ rate: 25, resolved: 5, total: 4 }).kind).toBe("invalid");
    expect(resolveResolutionRateState({ rate: 25, resolved: 1, total: 4 })).toEqual({
      kind: "ready", rate: 25, resolved: 1, total: 4,
    });
  });

  it("ranking ordena sem mutar e rejeita duplicado/sem apoio", () => {
    const input = [issue("a", 2), issue("b", 9), issue("c", 5)];
    const state = resolveTopSupportedState(input);
    expect(state.kind).toBe("ready");
    if (state.kind === "ready") {
      expect(state.issues.map((i) => i.id)).toEqual(["b", "c", "a"]);
    }
    expect(input.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(resolveTopSupportedState(undefined).kind).toBe("unavailable");
    expect(resolveTopSupportedState([]).kind).toBe("empty");
    expect(resolveTopSupportedState([issue("a", 1), issue("a", 2)]).kind).toBe("invalid");
    expect(resolveTopSupportedState([issue("a", 0)]).kind).toBe("invalid");
    expect(resolveTopSupportedState([issue("a", undefined)]).kind).toBe("invalid");
  });

  it("categorias: desconhecida nao vira undefined, ordena desc", () => {
    expect(resolveCategoryStatsState(undefined).kind).toBe("unavailable");
    expect(resolveCategoryStatsState({}).kind).toBe("empty");
    expect(
      resolveCategoryStatsState({ categoria_x: 3 } as never).kind,
    ).toBe("invalid");
    expect(resolveCategoryStatsState({ outro: -1 }).kind).toBe("invalid");
    const state = resolveCategoryStatsState({ outro: 1, buraco_via: 4 });
    expect(state.kind).toBe("ready");
    if (state.kind === "ready") {
      expect(state.entries[0]).toEqual({
        category: "buraco_via", label: "Buraco na via", count: 4,
      });
    }
  });

  it("analytics sem leitura nao afirma vazio nem 0%", () => {
    const html = renderToStaticMarkup(createElement(AdminCommunityIssuesAnalytics, {}));
    expect(html).toContain("Sem medicao disponivel");
    expect(html).not.toContain("0%");
    expect(html).not.toContain("Nenhum");
  });

  it("analytics invalido mostra erro, nao numero", () => {
    const html = renderToStaticMarkup(
      createElement(AdminCommunityIssuesAnalytics, {
        resolutionRate: { rate: 90, resolved: 1, total: 4 },
        topSupported: [issue("a", 0)],
        categoryStats: { outro: -2 },
      }),
    );
    expect(html).toContain("indisponivel");
    expect(html).not.toContain("90%");
  });
});
