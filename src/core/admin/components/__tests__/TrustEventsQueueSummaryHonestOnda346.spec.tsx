import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { TrustPolicyDecision } from "@/core/trust";
import { TrustEventsQueueSummary } from "../TrustEventsQueueSummary";
import {
  deriveAttentionState,
  formatAverageRating,
  formatCount,
  formatScore,
} from "../TrustEventsQueueSummary.model";

function decision(
  overrides: Partial<TrustPolicyDecision> = {},
): TrustPolicyDecision {
  return {
    profile_id: "perfil-123456",
    role: "driver",
    summary: {
      profile_id: "perfil-123456",
      role: "driver",
      average_rating: 2.4,
      total_events: 4,
      incident_count: 1,
      late_cancellation_count: 0,
      high_severity_count: 1,
      reliability_score: 42,
    },
    risk_level: "restricted",
    dispatch_policy: "review_before_assignment",
    recommended_action: "manual_review",
    recurrence_30d: 2,
    recurrence_90d: 3,
    reasons: ["score abaixo de 50"],
    ...overrides,
  };
}

describe("TrustEventsQueueSummary honesto (onda 346A)", () => {
  it("título conta só a fila de atenção, não todos os perfis", () => {
    render(
      <TrustEventsQueueSummary
        attentionTotal={1}
        attentionQueue={[decision()]}
      />,
    );
    expect(screen.getByText(/operacional \(1\)/)).toBeTruthy();
    expect(screen.getByText("Restrito")).toBeTruthy();
  });

  it("truncamento é dito: mostrando X de N, resto não some em silêncio", () => {
    render(
      <TrustEventsQueueSummary
        attentionTotal={11}
        attentionQueue={[decision(), decision({ profile_id: "outro-987654" })]}
      />,
    );
    expect(screen.getByText(/operacional \(11\)/)).toBeTruthy();
    expect(screen.getByText(/Mostrando 2 de 11/)).toBeTruthy();
    expect(screen.getByText(/9 perfis em atenção não exibidos/)).toBeTruthy();
  });

  it("vazio só com total zero provado; total>0 sem fila é inconsistência", () => {
    const { rerender } = render(
      <TrustEventsQueueSummary attentionTotal={0} attentionQueue={[]} />,
    );
    expect(screen.getByText(/Nenhum perfil com risco/)).toBeTruthy();

    rerender(
      <TrustEventsQueueSummary attentionTotal={3} attentionQueue={[]} />,
    );
    expect(screen.queryByText(/Nenhum perfil com risco/)).toBeNull();
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("total inválido não vira número no título", () => {
    render(
      <TrustEventsQueueSummary
        attentionTotal={Number.NaN}
        attentionQueue={[decision()]}
      />,
    );
    expect(screen.queryByText(/NaN/)).toBeNull();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Restrito")).toBeTruthy();
  });

  it("risco/ação fora do contrato são ditos desconhecidos, não em branco", () => {
    render(
      <TrustEventsQueueSummary
        attentionTotal={1}
        attentionQueue={[
          decision({
            risk_level: "misterioso" as TrustPolicyDecision["risk_level"],
            recommended_action:
              "banir" as TrustPolicyDecision["recommended_action"],
          }),
        ]}
      />,
    );
    expect(screen.getByText("Risco desconhecido")).toBeTruthy();
    expect(screen.getByText("Ação desconhecida")).toBeTruthy();
  });

  it("score/contagem/média impossíveis não são exibidos como fato", () => {
    const bad = decision({ recurrence_30d: -1, recurrence_90d: 1.5 });
    bad.summary = {
      ...bad.summary,
      reliability_score: Number.NaN,
      average_rating: 9,
    };
    render(
      <TrustEventsQueueSummary attentionTotal={1} attentionQueue={[bad]} />,
    );
    expect(screen.queryByText("NaN")).toBeNull();
    expect(screen.queryByText("9.0")).toBeNull();
    expect(screen.queryByText("-1")).toBeNull();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3);
  });

  it("modelo: estados e formatos", () => {
    expect(deriveAttentionState(0, 0)).toEqual({
      kind: "empty",
      total: 0,
      hidden: 0,
    });
    expect(deriveAttentionState(11, 8)).toEqual({
      kind: "ready",
      total: 11,
      hidden: 3,
    });
    expect(deriveAttentionState(2, 5).kind).toBe("inconsistent");
    expect(deriveAttentionState(-1, 0).kind).toBe("inconsistent");
    expect(formatScore(42)).toBe("42");
    expect(formatScore(101)).toBe("—");
    expect(formatCount(3)).toBe("3");
    expect(formatCount(2.5)).toBe("—");
    expect(formatAverageRating(null)).toBe("-");
    expect(formatAverageRating(4.26)).toBe("4.3");
    expect(formatAverageRating(Number.NaN)).toBe("—");
  });
});
