import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Onda 294A: AdminPricing ignorava o `error` de usePricingRules e
// PricingAuditLog ignorava o de usePricingAuditLog — falha de leitura
// virava "Nenhuma regra cadastrada" / "Nenhum registro de auditoria".

const auditState = vi.hoisted(() => ({
  current: {
    logs: [] as Record<string, unknown>[],
    loading: false,
    error: null as string | null,
    refetch: vi.fn(),
  },
}));

vi.mock("@/core/session/hooks/useSessionContext", () => ({
  useSessionContext: () => ({ activeProfile: { id: "admin-1" }, user: { id: "admin-1" } }),
}));
vi.mock("@/core/pricing/instance", () => ({
  pricingService: { updateRule: vi.fn() },
}));
vi.mock("../PricingRuleDialog", () => ({
  PricingRuleDialog: () => null,
}));
vi.mock("../../../hooks/usePricingAuditLog", () => ({
  usePricingAuditLog: () => auditState.current,
}));

import { PricingRulesList } from "../PricingRulesList";
import { PricingAuditLog } from "../PricingAuditLog";
import type { PricingRule } from "@/core/pricing/types";

const rule: PricingRule = {
  id: "rule-1",
  mode: "ride",
  name: "Regra corrida",
  baseFare: 5,
  pricePerKm: 2,
  pricePerMinute: 0.5,
  minimumFare: 8,
  isActive: true,
};

describe("PricingRulesList erro != vazio (onda 294A)", () => {
  it("erro sem regras mostra erro + retry, nunca 'nenhuma regra'", () => {
    const onRefetch = vi.fn();
    render(<PricingRulesList rules={[]} loading={false} error="Falha de rede" onRefetch={onRefetch} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Nenhuma regra cadastrada")).toBeNull();
    fireEvent.click(screen.getByText("Tentar novamente"));
    expect(onRefetch).toHaveBeenCalledTimes(1);
  });

  it("vazio confirmado (sem erro) continua dizendo que nao ha regras", () => {
    render(<PricingRulesList rules={[]} loading={false} error={null} onRefetch={vi.fn()} />);
    expect(screen.getByText("Nenhuma regra cadastrada")).toBeTruthy();
  });

  it("erro com regras em tela avisa que a lista pode estar desatualizada", () => {
    render(<PricingRulesList rules={[rule]} loading={false} error="Falha de rede" onRefetch={vi.fn()} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText(/pode estar desatualizada/)).toBeTruthy();
    expect(screen.getByText("Regra corrida")).toBeTruthy();
  });
});

describe("PricingAuditLog erro != vazio (onda 294A)", () => {
  it("erro sem logs mostra erro + retry, nunca 'nenhum registro'", () => {
    auditState.current = { logs: [], loading: false, error: "Falha de rede", refetch: vi.fn() };
    render(<PricingAuditLog />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Nenhum registro de auditoria")).toBeNull();
    fireEvent.click(screen.getByText("Tentar novamente"));
    expect(auditState.current.refetch).toHaveBeenCalledTimes(1);
  });

  it("vazio confirmado (sem erro) continua dizendo que nao ha registros", () => {
    auditState.current = { logs: [], loading: false, error: null, refetch: vi.fn() };
    render(<PricingAuditLog />);
    expect(screen.getByText("Nenhum registro de auditoria")).toBeTruthy();
  });
});
