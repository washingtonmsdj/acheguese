import { beforeEach, describe, expect, it, vi } from "vitest";

const getLifecycle = vi.fn();
const transitionTo = vi.fn();
const adminRedispatch = vi.fn();

vi.mock("@/core/admin/services/AdminMotoboyReadService", () => ({
  AdminMotoboyReadService: {
    listDeliveries: vi.fn(),
    listStatsRows: vi.fn(),
  },
}));
vi.mock("@/core/mobility/core/RideOperationalService", () => ({
  RideOperationalService: { transitionTo: (...args: unknown[]) => transitionTo(...args) },
}));
vi.mock("@/core/mobility/services/MobilityRpcService", () => ({
  MobilityRpcService: { adminRedispatch: (...args: unknown[]) => adminRedispatch(...args) },
}));
vi.mock("@/core/mobility/services/RideOperationalContextReadService", () => ({
  RideOperationalContextReadService: {
    getLifecycle: (...args: unknown[]) => getLifecycle(...args),
  },
}));

import { AdminMotoboyOperationsService } from "../AdminMotoboyOperationsService";

const RIDE_ID = "ride-1";
const OTHER_ID = "ride-2";

function lifecycle(overrides: Record<string, unknown> = {}) {
  return {
    id: RIDE_ID,
    status: "driver_assigned",
    passenger_profile_id: "passenger-1",
    driver_profile_id: "driver-1",
    ride_mode: "motoboy",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  getLifecycle.mockResolvedValue(lifecycle());
  transitionTo.mockResolvedValue({
    success: true,
    rideId: RIDE_ID,
    fromState: "driver_assigned",
    toState: "cancelled_by_passenger",
    newState: "cancelled_by_passenger",
  });
  adminRedispatch.mockResolvedValue({
    success: true,
    ride_id: RIDE_ID,
    from_state: "driver_assigned",
    to_state: "searching_driver",
    driver_profile_id: "driver-1",
  });
});

describe("AdminMotoboyOperationsService.cancelOperational", () => {
  it("cancela com sucesso provado da mesma entrega e estado destino", async () => {
    await expect(
      AdminMotoboyOperationsService.cancelOperational(RIDE_ID, "  sem coleta  "),
    ).resolves.toBeUndefined();
    expect(transitionTo).toHaveBeenCalledWith(
      RIDE_ID,
      "cancelled_by_passenger",
      "system",
      "Intervencao administrativa: sem coleta",
    );
  });

  it("motivo em branco vira justificativa padrao, nunca auditoria vazia", async () => {
    await AdminMotoboyOperationsService.cancelOperational(RIDE_ID, "   ");
    expect(transitionTo).toHaveBeenCalledWith(
      RIDE_ID,
      "cancelled_by_passenger",
      "system",
      "Intervencao administrativa: Cancelamento operacional",
    );
  });

  it("id em branco nao consulta nem muta", async () => {
    await expect(
      AdminMotoboyOperationsService.cancelOperational("  ", "x"),
    ).rejects.toThrow("nao identificada");
    expect(getLifecycle).not.toHaveBeenCalled();
    expect(transitionTo).not.toHaveBeenCalled();
  });

  it("lifecycle de outra entrega nao autoriza o cancelamento", async () => {
    getLifecycle.mockResolvedValue(lifecycle({ id: OTHER_ID }));
    await expect(
      AdminMotoboyOperationsService.cancelOperational(RIDE_ID, "x"),
    ).rejects.toThrow("nao corresponde");
    expect(transitionTo).not.toHaveBeenCalled();
  });

  it("corrida de passageiro nao e cancelada pela superficie motoboy", async () => {
    getLifecycle.mockResolvedValue(lifecycle({ ride_mode: "passenger" }));
    await expect(
      AdminMotoboyOperationsService.cancelOperational(RIDE_ID, "x"),
    ).rejects.toThrow("exige entrega motoboy");
    expect(transitionTo).not.toHaveBeenCalled();
  });

  it.each([
    ["success string truthy", { success: "false", rideId: RIDE_ID, toState: "cancelled_by_passenger", newState: "cancelled_by_passenger" }],
    ["sucesso de outra entrega", { success: true, rideId: OTHER_ID, toState: "cancelled_by_passenger", newState: "cancelled_by_passenger" }],
    ["estado destino divergente", { success: true, rideId: RIDE_ID, toState: "failed", newState: "failed" }],
    ["sem prova de estado", { success: true, rideId: RIDE_ID }],
    ["payload nulo", null],
  ])("nao afirma encerramento com %s", async (_label, result) => {
    transitionTo.mockResolvedValue(result);
    await expect(
      AdminMotoboyOperationsService.cancelOperational(RIDE_ID, "x"),
    ).rejects.toThrow(/nao aplicado|nao confirmado/);
  });

  it("erro explicito da transicao continua propagado", async () => {
    transitionTo.mockResolvedValue({ success: false, error: "transicao recusada" });
    await expect(
      AdminMotoboyOperationsService.cancelOperational(RIDE_ID, "x"),
    ).rejects.toThrow("transicao recusada");
  });
});

describe("AdminMotoboyOperationsService.redispatch", () => {
  it("reencaminha com sucesso provado da mesma entrega", async () => {
    await expect(
      AdminMotoboyOperationsService.redispatch(RIDE_ID),
    ).resolves.toBeUndefined();
    expect(adminRedispatch).toHaveBeenCalledWith(
      RIDE_ID,
      "Reencaminhamento manual pelo admin",
    );
  });

  it("id em branco nao chama o broker", async () => {
    await expect(AdminMotoboyOperationsService.redispatch("")).rejects.toThrow(
      "nao identificada",
    );
    expect(adminRedispatch).not.toHaveBeenCalled();
  });

  it.each([
    ["sucesso de outra entrega", { success: true, ride_id: OTHER_ID, from_state: "driver_assigned", to_state: "searching_driver" }],
    ["destino divergente", { success: true, ride_id: RIDE_ID, from_state: "driver_assigned", to_state: "driver_assigned" }],
    ["origem nao elegivel", { success: true, ride_id: RIDE_ID, from_state: "searching_driver", to_state: "searching_driver" }],
    ["sem prova de identidade/estado", { success: true }],
    ["payload nulo", null],
  ])("nao afirma reencaminhamento com %s", async (_label, result) => {
    adminRedispatch.mockResolvedValue(result);
    await expect(AdminMotoboyOperationsService.redispatch(RIDE_ID)).rejects.toThrow(
      /nao aplicado|nao confirmado/,
    );
  });

  it("recusa do broker continua propagada com o motivo", async () => {
    adminRedispatch.mockResolvedValue({
      success: false,
      reason: "invalid_state",
      ride_id: RIDE_ID,
    });
    await expect(AdminMotoboyOperationsService.redispatch(RIDE_ID)).rejects.toThrow(
      "Redispatch nao aplicado: invalid_state",
    );
  });
});
