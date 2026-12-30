import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AdminStatsCard } from "./AdminStatsCard";
import {
  adminStatsTrendDisplay,
  adminStatsValueDisplay,
} from "./AdminStatsCard.model";

describe("AdminStatsCard onda328 — métrica não provada não vira número", () => {
  it("valor não finito ou vazio exibe --, zero provado continua 0", () => {
    expect(adminStatsValueDisplay(Number.NaN)).toBe("--");
    expect(adminStatsValueDisplay(Number.POSITIVE_INFINITY)).toBe("--");
    expect(adminStatsValueDisplay(Number.NEGATIVE_INFINITY)).toBe("--");
    expect(adminStatsValueDisplay("")).toBe("--");
    expect(adminStatsValueDisplay("   ")).toBe("--");
    expect(adminStatsValueDisplay(0)).toBe("0");
    expect(adminStatsValueDisplay(42)).toBe("42");
    expect(adminStatsValueDisplay("R$ 10,00")).toBe("R$ 10,00");
  });

  it("tendência não finita some; sinal vem do valor, zero é neutro", () => {
    expect(adminStatsTrendDisplay(undefined)).toBeNull();
    expect(
      adminStatsTrendDisplay({ value: Number.NaN, isPositive: true }),
    ).toBeNull();
    expect(
      adminStatsTrendDisplay({
        value: Number.POSITIVE_INFINITY,
        isPositive: true,
      }),
    ).toBeNull();
    // Sentimento positivo com queda real: nunca "+-5%".
    expect(adminStatsTrendDisplay({ value: -5, isPositive: true })).toEqual({
      label: "-5%",
      tone: "positive",
    });
    expect(adminStatsTrendDisplay({ value: 5, isPositive: false })).toEqual({
      label: "+5%",
      tone: "negative",
    });
    expect(adminStatsTrendDisplay({ value: 0, isPositive: true })).toEqual({
      label: "0%",
      tone: "neutral",
    });
  });

  it("render não mostra NaN/Infinity nem +- no cartão", () => {
    render(
      <AdminStatsCard
        title="Taxa"
        value={Number.NaN}
        trend={{ value: -5, isPositive: true }}
      />,
    );
    expect(screen.getByText("--")).toBeTruthy();
    expect(screen.getByText("-5%")).toBeTruthy();
    expect(screen.queryByText(/NaN|Infinity|\+-/)).toBeNull();
  });

  it("render mantém zero provado e omite tendência inválida", () => {
    render(
      <AdminStatsCard
        title="Total"
        value={0}
        trend={{ value: Number.NaN, isPositive: true }}
      />,
    );
    expect(screen.getByText("0")).toBeTruthy();
    expect(screen.queryByText(/NaN|%/)).toBeNull();
  });
});
