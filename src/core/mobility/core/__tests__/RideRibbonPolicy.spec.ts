import { describe, expect, it } from "vitest";
import { resolveRideRibbonPosition } from "@/core/mobility/core/RideRibbonPolicy";
import { RIDE_STATE, RideStateMachine } from "@/core/mobility/core/RideStateMachine";

describe("fita do pedido", () => {
  it("não anda antes do aceite", () => {
    for (const status of ["requested", "searching_driver", "driver_assigned"]) {
      expect(resolveRideRibbonPosition(status)).toEqual({ step: 1, moving: false });
    }
    expect(resolveRideRibbonPosition("driver_accepted")).toEqual({ step: 1, moving: true });
  });

  it("todo estado aberto tem posição", () => {
    for (const state of Object.values(RIDE_STATE)) {
      if (!RideStateMachine.isFinalState(state) && state !== RIDE_STATE.FAILED_DELIVERY) {
        expect(resolveRideRibbonPosition(state), state).not.toBeNull();
      }
    }
  });

  it("some em cancelamento, falha e estado desconhecido", () => {
    for (const status of [
      "cancelled_by_driver", "cancelled_by_passenger", "cancelled",
      "expired", "failed", "failed_delivery", "driver_arrived", "xpto", "", null,
    ]) {
      expect(resolveRideRibbonPosition(status), String(status)).toBeNull();
    }
  });
});
