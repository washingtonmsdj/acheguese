import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { toRideRequestContract } from "../RideRequestContractMapper";
import {
  DELIVERY_ACTION_NOT_FOUND_MESSAGE,
  DELIVERY_ACTION_WRONG_SOURCE_MESSAGE,
  resolveDeliveryActionBlock,
} from "@/core/mobility/services/deliveryActionGuard";

const ride = (over: Record<string, unknown> = {}) =>
  toRideRequestContract({
    id: "r1", passenger_profile_id: "p1", driver_profile_id: null,
    source_id: "biz1", source_type: "business", ride_mode: "motoboy",
    origin: "A", destination: "B",
    origin_lat: 0, origin_lng: 0, destination_lat: 0, destination_lng: 0,
    status: "requested", suggested_price: null, final_price: null,
    driver_assigned_at: null, passenger_boarded_at: null,
    payment_method: null, departure_time: null, observation: null,
    driver_accepted_at: null, started_at: null, completed_at: null,
    passenger_confirmed_at: null, cancelled_at: null,
    created_at: "2026-01-01", updated_at: "2026-01-01", ...over,
  } as never);

describe("entregas: portao das acoes de escrita por origem (mobilidade-entregas onda6)", () => {
  it("libera entrega motoboy da propria origem", () => {
    expect(resolveDeliveryActionBlock(ride(), "business", "biz1")).toBeNull();
    expect(
      resolveDeliveryActionBlock(
        ride({ source_type: "gastronomy", source_id: "order1" }),
        "gastronomy",
        "order1",
      ),
    ).toBeNull();
    expect(
      resolveDeliveryActionBlock(
        ride({ source_type: "passenger", source_id: null }),
        "passenger",
      ),
    ).toBeNull();
  });

  it("bloqueia corrida inexistente ou leitura falhou (fail-closed)", () => {
    expect(resolveDeliveryActionBlock(null, "business", "biz1")).toBe(
      DELIVERY_ACTION_NOT_FOUND_MESSAGE,
    );
    expect(resolveDeliveryActionBlock(undefined, "business", "biz1")).toBe(
      DELIVERY_ACTION_NOT_FOUND_MESSAGE,
    );
  });

  it("bloqueia entrega de outro contexto: outra empresa, gastronomia, corrida comum, origem suja", () => {
    expect(resolveDeliveryActionBlock(ride(), "business", "outra")).toBe(
      DELIVERY_ACTION_WRONG_SOURCE_MESSAGE,
    );
    expect(
      resolveDeliveryActionBlock(
        ride({ source_type: "gastronomy", source_id: "order1" }),
        "business",
        "biz1",
      ),
    ).toBe(DELIVERY_ACTION_WRONG_SOURCE_MESSAGE);
    expect(
      resolveDeliveryActionBlock(ride({ ride_mode: "ride" }), "business", "biz1"),
    ).toBe(DELIVERY_ACTION_WRONG_SOURCE_MESSAGE);
    expect(
      resolveDeliveryActionBlock(ride({ source_type: null }), "business", "biz1"),
    ).toBe(DELIVERY_ACTION_WRONG_SOURCE_MESSAGE);
  });

  it("fiacao: useDelivery confere o portao antes de cada mutacao", () => {
    const hook = readFileSync(
      "src/modules/mobility/hooks/useDelivery.ts",
      "utf8",
    );
    expect(hook).toContain("resolveDeliveryActionBlock");
    // O portao roda dentro do helper unico e as 5 acoes passam por ele
    // antes de qualquer chamada ao RideOperationalService.
    expect(hook).toContain("guardDeliveryAction");
    const guardAt = hook.indexOf("const guardDeliveryAction");
    expect(guardAt).toBeGreaterThan(-1);
    for (const action of [
      "RideOperationalService.cancelRide",
      "RideOperationalService.confirmPickup",
      "RideOperationalService.startDelivery",
      "RideOperationalService.confirmDelivery",
      "RideOperationalService.failDelivery",
    ]) {
      const callAt = hook.indexOf(action);
      expect(callAt, action).toBeGreaterThan(-1);
      const before = hook.slice(guardAt, callAt);
      expect(before, action).toContain("guardDeliveryAction(");
    }
  });
});
