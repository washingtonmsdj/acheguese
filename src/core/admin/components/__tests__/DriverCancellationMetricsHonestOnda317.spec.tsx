import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  formatCancellationRate,
  resolveDriverCancellationState,
  type DriverCancellationInputRow,
} from "../DriverCancellationMetrics.model";

const getDriversWithStats = vi.fn();
const getModerationRows = vi.fn();

vi.mock("@/core/admin", () => ({
  adminMobilityService: { getDriversWithStats: () => getDriversWithStats() },
}));
vi.mock("@/core/admin/services/AdminDriverModerationService", () => ({
  AdminDriverModerationService: {
    getModerationRows: (ids: string[]) => getModerationRows(ids),
  },
}));
vi.mock("@/core/admin/services/AdminMobilityRuntimeService", () => ({
  adminMobilityRuntimeService: { createDriverModerationEvent: vi.fn() },
}));
vi.mock("@/core/admin/services/AdminUserService", () => ({
  AdminUserService: { unsuspendProfile: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { DriverCancellationMetrics } from "../DriverCancellationMetrics";

function row(
  overrides: Partial<DriverCancellationInputRow> = {},
): DriverCancellationInputRow {
  return {
    id: "driver-1",
    name: "Ana",
    assignedRideCount: 10,
    driverCancelledRideCount: 1,
    driverCancellationRate: 10,
    suspensionCount: 0,
    moderation: { is_suspended: false },
    ...overrides,
  };
}

describe("resolveDriverCancellationState (onda 317A)", () => {
  it("vazio confirmado nao inventa taxa", () => {
    expect(resolveDriverCancellationState([])).toEqual({ status: "empty" });
    expect(formatCancellationRate(null)).toBe("N/A");
  });

  it("sem denominador a taxa e null, nunca 0%", () => {
    const state = resolveDriverCancellationState([
      row({ assignedRideCount: 0, driverCancelledRideCount: 0, driverCancellationRate: 0 }),
    ]);
    expect(state.status).toBe("ready");
    if (state.status === "ready") {
      expect(state.overallCancellationRate).toBeNull();
      expect(state.drivers[0].cancellationRate).toBeNull();
    }
  });

  it("moderacao ausente (erro engolido pelo servico) e invalido, nao zero suspensos", () => {
    const state = resolveDriverCancellationState([row({ moderation: undefined })]);
    expect(state.status).toBe("invalid");
  });

  it("rejeita impossiveis: canceladas>atribuidas, fracionario, taxa divergente/NaN, duplicado", () => {
    expect(
      resolveDriverCancellationState([row({ driverCancelledRideCount: 11 })]).status,
    ).toBe("invalid");
    expect(
      resolveDriverCancellationState([row({ assignedRideCount: 10.5 })]).status,
    ).toBe("invalid");
    expect(
      resolveDriverCancellationState([row({ driverCancellationRate: 50 })]).status,
    ).toBe("invalid");
    expect(
      resolveDriverCancellationState([row({ driverCancellationRate: Number.NaN })]).status,
    ).toBe("invalid");
    expect(resolveDriverCancellationState([row(), row()]).status).toBe("invalid");
  });

  it("data de expiracao invalida nao quebra e e sinalizada", () => {
    const state = resolveDriverCancellationState([
      row({
        moderation: { is_suspended: true, suspended_until: "nao-e-data" },
      }),
    ]);
    expect(state.status).toBe("ready");
    if (state.status === "ready") {
      expect(state.suspendedDrivers[0].suspendedUntil).toBeNull();
      expect(state.suspendedDrivers[0].suspendedUntilInvalid).toBe(true);
    }
  });

  it("ordena por taxa derivada sem mutar a entrada", () => {
    const rows = [
      row({ id: "a", name: "Ana" }),
      row({
        id: "b",
        name: "Beto",
        assignedRideCount: 4,
        driverCancelledRideCount: 2,
        driverCancellationRate: 50,
      }),
    ];
    const state = resolveDriverCancellationState(rows);
    expect(rows[0].id).toBe("a");
    if (state.status === "ready") {
      expect(state.drivers.map((d) => d.id)).toEqual(["b", "a"]);
      expect(state.overallCancellationRate).toBeCloseTo((3 / 14) * 100);
    }
  });
});

describe("DriverCancellationMetrics render (onda 317A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("erro de leitura mostra erro+retry, nao cards zerados", async () => {
    getDriversWithStats.mockRejectedValue(new Error("boom"));
    render(<DriverCancellationMetrics />);
    await waitFor(() =>
      expect(screen.getByText("Falha ao carregar cancelamentos")).toBeTruthy(),
    );
    expect(screen.queryByText("Suspensos agora")).toBeNull();
    expect(screen.queryByText("0.0%")).toBeNull();
  });

  it("leitura valida sem corridas mostra N/A, nao 0.0%", async () => {
    getDriversWithStats.mockResolvedValue([
      {
        profile_id: "driver-1",
        name: "Ana",
        assigned_ride_count: 0,
        driver_cancelled_ride_count: 0,
        driver_cancellation_rate: 0,
        suspension_count: 0,
      },
    ]);
    getModerationRows.mockResolvedValue(
      new Map([["driver-1", { id: "driver-1", is_suspended: false }]]),
    );
    render(<DriverCancellationMetrics />);
    await waitFor(() => expect(screen.getByText("Suspensos agora")).toBeTruthy());
    expect(screen.getAllByText("N/A").length).toBeGreaterThan(0);
    expect(screen.queryByText("0.0%")).toBeNull();
  });
});
