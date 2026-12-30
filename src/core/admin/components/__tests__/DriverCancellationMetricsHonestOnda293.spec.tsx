// Onda 293A (admin painel/metricas, erro != vazio / metrica inventada):
// DriverCancellationMetrics (aba de AdminMotoristas) engolia a falha de
// carga num toast e renderizava o painel zerado — 0,0% de cancelamento,
// 0 suspensos, 0 cancelamentos — como se fossem valores reais confirmados.
// Sem corridas atribuidas a taxa tambem era 0,0% (desempenho perfeito
// inventado) e a lista vazia nao dizia nada. Agora: erro honesto + retry
// sem metricas, taxa N/A sem denominador, vazio real explicito, e falha
// apos sucesso parcial de reativacao recarrega o estado real.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  getDriversWithStats: vi.fn(),
  getModerationRows: vi.fn(),
  unsuspendProfile: vi.fn(),
  createDriverModerationEvent: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/core/admin", () => ({
  adminMobilityService: { getDriversWithStats: h.getDriversWithStats },
}));
vi.mock("@/core/admin/services/AdminDriverModerationService", () => ({
  AdminDriverModerationService: { getModerationRows: h.getModerationRows },
}));
vi.mock("@/core/admin/services/AdminMobilityRuntimeService", () => ({
  adminMobilityRuntimeService: {
    createDriverModerationEvent: h.createDriverModerationEvent,
  },
}));
vi.mock("@/core/admin/services/AdminUserService", () => ({
  AdminUserService: { unsuspendProfile: h.unsuspendProfile },
}));
vi.mock("sonner", () => ({
  toast: { error: h.toastError, success: h.toastSuccess },
}));

import { DriverCancellationMetrics } from "../DriverCancellationMetrics";

function driver(overrides: Record<string, unknown> = {}) {
  return {
    id: "d1",
    profile_id: "p1",
    user_id: "u1",
    name: "Motorista Um",
    rating: 4.5,
    total_rides: 10,
    is_verified: true,
    assigned_ride_count: 10,
    driver_cancelled_ride_count: 1,
    driver_cancellation_rate: 10,
    suspension_count: 0,
    ...overrides,
  };
}

describe("DriverCancellationMetrics: erro honesto, nao painel zerado (onda 293)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getModerationRows.mockResolvedValue(
      new Map([["p1", { profile_id: "p1", is_suspended: false }]]),
    );
  });

  it("falha de carga mostra erro + retry e nenhuma metrica zerada", async () => {
    h.getDriversWithStats.mockRejectedValue(new Error("boom"));

    render(<DriverCancellationMetrics />);

    expect(
      await screen.findByText("Falha ao carregar cancelamentos"),
    ).toBeTruthy();
    expect(screen.queryByText("0.0%")).toBeNull();
    expect(screen.queryByText("Suspensos agora")).toBeNull();
    expect(screen.queryByText("Cancelamentos do motorista")).toBeNull();
  });

  it("retry apos erro carrega as metricas reais", async () => {
    h.getDriversWithStats
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce([driver()]);

    render(<DriverCancellationMetrics />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    );

    expect(await screen.findByText("Motorista Um")).toBeTruthy();
    expect(screen.getAllByText("10.0%").length).toBeGreaterThan(0);
    expect(
      screen.queryByText("Falha ao carregar cancelamentos"),
    ).toBeNull();
  });

  it("sem corridas atribuidas a taxa e N/A, nao 0,0% inventado", async () => {
    h.getDriversWithStats.mockResolvedValue([
      driver({
        assigned_ride_count: 0,
        driver_cancelled_ride_count: 0,
        driver_cancellation_rate: 0,
      }),
    ]);

    render(<DriverCancellationMetrics />);

    expect((await screen.findAllByText("N/A")).length).toBeGreaterThan(0);
    expect(screen.queryByText("0.0%")).toBeNull();
  });

  it("lista vazia confirmada e dita como vazia (distinta de erro)", async () => {
    h.getDriversWithStats.mockResolvedValue([]);

    render(<DriverCancellationMetrics />);

    expect(
      await screen.findByText(/Nenhum motorista retornou na leitura confirmada/),
    ).toBeTruthy();
    expect(screen.queryByText("0.0%")).toBeNull();
  });

  it("falha no evento apos remover suspensao recarrega o estado real", async () => {
    h.getDriversWithStats.mockResolvedValue([driver()]);
    h.getModerationRows
      .mockResolvedValueOnce(
        new Map([
          [
            "p1",
            {
              profile_id: "p1",
              is_suspended: true,
              suspension_reason: "cancelamentos",
              suspended_until: null,
            },
          ],
        ]),
      )
      .mockResolvedValue(
        new Map([["p1", { profile_id: "p1", is_suspended: false }]]),
      );
    h.unsuspendProfile.mockResolvedValue(undefined);
    h.createDriverModerationEvent.mockRejectedValue(new Error("audit down"));

    render(<DriverCancellationMetrics />);

    fireEvent.click(await screen.findByRole("button", { name: /Reativar/ }));

    await waitFor(() => expect(h.getDriversWithStats).toHaveBeenCalledTimes(2));
    expect(h.toastError).toHaveBeenCalledWith("Erro ao remover suspensão");
    // Painel reflete o real: nao exibe mais o motorista como suspenso.
    await waitFor(() =>
      expect(screen.queryByText("Motoristas suspensos (1)")).toBeNull(),
    );
  });
});
