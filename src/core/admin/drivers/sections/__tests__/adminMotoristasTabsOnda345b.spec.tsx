import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/components/ui/tabs", () => ({
  Tabs: ({
    value,
    onValueChange,
    children,
  }: {
    value: string;
    onValueChange: (next: string) => void;
    children: React.ReactNode;
  }) => (
    <div data-testid="tabs" data-value={value}>
      <button type="button" onClick={() => onValueChange("aba-inventada")}>
        emitir-invalida
      </button>
      <button type="button" onClick={() => onValueChange("metricas")}>
        emitir-metricas
      </button>
      {children}
    </div>
  ),
  TabsList: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
  TabsContent: ({
    value,
    children,
  }: {
    value: string;
    children: React.ReactNode;
  }) => <section data-tab-content={value}>{children}</section>,
}));

vi.mock("@/core/admin/components", () => ({
  DriverOperationalMetrics: ({
    drivers,
  }: {
    drivers: ReadonlyArray<{ id: string }>;
  }) => (
    <div data-testid="metricas">
      {drivers.map((driver) => driver.id).join(",")}
    </div>
  ),
  DriverCancellationMetrics: () => null,
  ReputationManagementPanel: () => null,
  MobilitySettingsPanel: () => null,
}));

import { AdminMotoristasTabsSection } from "../AdminMotoristasTabsSection";
import {
  adminMotoristasMetricDrivers,
  resolveAdminMotoristasTab,
} from "../adminMotoristasTabs.model";
import type { DriverRequest } from "../types";

function driver(id: string): DriverRequest {
  return {
    id,
    profile_id: id,
    name: `Motorista ${id}`,
    is_online: true,
    rating: 5,
    total_rides: 10,
    created_at: "2026-12-18T00:00:00.000Z",
    verification_status: "verified",
    is_suspended: false,
  };
}

describe("resolveAdminMotoristasTab (onda 345B)", () => {
  it("mantém cada aba provada", () => {
    for (const tab of [
      "gestao",
      "metricas",
      "cancelamento",
      "reputacao",
      "configuracoes",
    ]) {
      expect(resolveAdminMotoristasTab(tab)).toBe(tab);
    }
  });

  it("valor desconhecido, em branco ou não-string cai para gestão, nunca tela vazia", () => {
    for (const value of ["", "   ", "Gestao", "gestao ", "admin", null, undefined, 42, {}]) {
      expect(resolveAdminMotoristasTab(value)).toBe("gestao");
    }
  });
});

describe("adminMotoristasMetricDrivers (onda 345B)", () => {
  it("deduplica por identidade aparada e descarta linha sem id provado", () => {
    const rows = [
      driver("d1"),
      driver(" d1 "),
      driver(""),
      driver("   "),
      null,
      "lixo",
      { id: 7 },
      driver("d2"),
    ] as unknown as DriverRequest[];

    expect(adminMotoristasMetricDrivers(rows).map((row) => row.id)).toEqual([
      "d1",
      "d2",
    ]);
  });

  it("não-array vira lista vazia provada, sem derrubar a aba", () => {
    expect(adminMotoristasMetricDrivers(undefined)).toEqual([]);
    expect(adminMotoristasMetricDrivers(null)).toEqual([]);
    expect(adminMotoristasMetricDrivers({})).toEqual([]);
  });
});

describe("AdminMotoristasTabsSection (onda 345B)", () => {
  it("aba inválida do pai abre a gestão e emissão inválida não contamina o pai", () => {
    const onTabChange = vi.fn();
    render(
      <AdminMotoristasTabsSection
        activeTab="aba-que-nao-existe"
        onTabChange={onTabChange}
        drivers={[driver("d1"), driver("d1"), driver("d2")]}
      >
        <p>conteúdo da gestão</p>
      </AdminMotoristasTabsSection>,
    );

    expect(screen.getByTestId("tabs")).toHaveAttribute("data-value", "gestao");
    // Métricas contam cada motorista uma vez só.
    expect(screen.getByTestId("metricas")).toHaveTextContent("d1,d2");

    fireEvent.click(screen.getByText("emitir-invalida"));
    expect(onTabChange).toHaveBeenCalledWith("gestao");

    fireEvent.click(screen.getByText("emitir-metricas"));
    expect(onTabChange).toHaveBeenCalledWith("metricas");
  });

  it("aba válida do pai é respeitada", () => {
    render(
      <AdminMotoristasTabsSection
        activeTab="reputacao"
        onTabChange={vi.fn()}
        drivers={[]}
      >
        <p>conteúdo da gestão</p>
      </AdminMotoristasTabsSection>,
    );

    expect(screen.getByTestId("tabs")).toHaveAttribute(
      "data-value",
      "reputacao",
    );
  });
});
