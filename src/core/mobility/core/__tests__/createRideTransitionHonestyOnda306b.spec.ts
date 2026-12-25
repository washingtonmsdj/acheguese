import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda306b: createRide/createDelivery ignoravam o resultado de
// transitionTo(searching_driver) — que reporta falha no retorno, sem
// lancar — e devolviam success:true/newState:searching_driver mesmo
// quando a corrida/entrega nunca entrou em busca. O passageiro via
// "Corrida solicitada!" para uma corrida parada. Sucesso agora exige a
// transicao provada; na falha, success:false com o rideId criado.

const creationMock = vi.hoisted(() => ({
  createRide: vi.fn(),
  createDelivery: vi.fn(),
}));

vi.mock("../../services/MobilityCreationService", () => ({
  MobilityCreationService: creationMock,
}));
vi.mock("../RideDispatchService", () => ({
  RideDispatchService: { acceptRide: vi.fn() },
}));
vi.mock("../../services/MobilityRpcService", () => ({
  MobilityRpcService: {
    transitionRideState: vi.fn(),
    transitionDeliveryState: vi.fn(),
  },
}));
vi.mock("../../services/RideOperationalContextReadService", () => ({
  RideOperationalContextReadService: { getLifecycle: vi.fn() },
}));
vi.mock("../../services/OperationalVerificationService", () => ({
  OperationalVerificationService: {
    getVerificationStatusResult: vi.fn(),
    verifyPIN: vi.fn(),
  },
}));
vi.mock("@/core/mobility/delivery/services/OrderDeliveryLinkService", () => ({
  OrderDeliveryLinkService: { syncRideStatusToOrder: vi.fn() },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { RideOperationalService } from "../RideOperationalService";
import { RIDE_STATE } from "../RideStateMachine";

const RIDE_ID = "ride-306b";

describe("criacao de corrida/entrega: sucesso exige searching_driver provado (onda306b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    creationMock.createRide.mockResolvedValue({
      success: true,
      ride_id: RIDE_ID,
    });
    creationMock.createDelivery.mockResolvedValue({
      success: true,
      ride_id: RIDE_ID,
    });
  });

  it("corrida: transicao falha -> success:false com rideId e o erro da transicao", async () => {
    vi.spyOn(RideOperationalService, "transitionTo").mockResolvedValue({
      success: false,
      rideId: RIDE_ID,
      error: "Ride state transition was not applied",
    });

    const result = await RideOperationalService.createRide({
      priceQuoteId: "quote-1",
    });

    expect(result.success).toBe(false);
    expect(result.rideId).toBe(RIDE_ID);
    expect(result.newState).toBeUndefined();
    expect(result.error).toContain("not applied");
  });

  it("corrida: transicao 'sucesso' em outro estado nao vira searching_driver", async () => {
    vi.spyOn(RideOperationalService, "transitionTo").mockResolvedValue({
      success: true,
      rideId: RIDE_ID,
      newState: RIDE_STATE.REQUESTED,
      toState: RIDE_STATE.REQUESTED,
    });

    const result = await RideOperationalService.createRide({
      priceQuoteId: "quote-1",
    });

    expect(result.success).toBe(false);
    expect(result.rideId).toBe(RIDE_ID);
    expect(result.error).toContain("busca de motorista");
  });

  it("corrida: caminho feliz mantem success:true em searching_driver", async () => {
    vi.spyOn(RideOperationalService, "transitionTo").mockResolvedValue({
      success: true,
      rideId: RIDE_ID,
      newState: RIDE_STATE.SEARCHING_DRIVER,
      toState: RIDE_STATE.SEARCHING_DRIVER,
    });

    const result = await RideOperationalService.createRide({
      priceQuoteId: "quote-1",
    });

    expect(result).toEqual({
      success: true,
      rideId: RIDE_ID,
      newState: RIDE_STATE.SEARCHING_DRIVER,
    });
  });

  it("entrega: transicao falha -> success:false com rideId, sem sucesso falso", async () => {
    vi.spyOn(RideOperationalService, "transitionTo").mockResolvedValue({
      success: false,
      rideId: RIDE_ID,
      error: "Ride not found",
    });

    const result = await RideOperationalService.createDelivery({
      priceQuoteId: "quote-1",
      sourceType: "passenger",
      recipientName: "Maria",
    });

    expect(result.success).toBe(false);
    expect(result.rideId).toBe(RIDE_ID);
    expect(result.newState).toBeUndefined();
    expect(result.error).toContain("Ride not found");
  });

  it("entrega: caminho feliz mantem success:true em searching_driver", async () => {
    vi.spyOn(RideOperationalService, "transitionTo").mockResolvedValue({
      success: true,
      rideId: RIDE_ID,
      newState: RIDE_STATE.SEARCHING_DRIVER,
      toState: RIDE_STATE.SEARCHING_DRIVER,
    });

    const result = await RideOperationalService.createDelivery({
      priceQuoteId: "quote-1",
      sourceType: "passenger",
      recipientName: "Maria",
    });

    expect(result).toEqual({
      success: true,
      rideId: RIDE_ID,
      newState: RIDE_STATE.SEARCHING_DRIVER,
    });
  });
});
