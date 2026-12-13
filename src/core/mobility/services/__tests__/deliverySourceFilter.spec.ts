import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { toRideRequestContract } from "../RideRequestContractMapper";
import { RIDE_REQUEST_READ_SELECT } from "../RideRequestReadModel";
import { isDeliveryRideOfSource } from "@/modules/mobility/hooks/deliverySourceFilter";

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

describe("entregas da empresa: recorte por origem (mobilidade-entregas)", () => {
  it("mapper carrega source_type valido e anula origem fora do contrato", () => {
    expect(ride().source_type).toBe("business");
    expect(ride({ source_type: "gastronomy" }).source_type).toBe("gastronomy");
    expect(ride({ source_type: "inventado" }).source_type).toBeNull();
    expect(ride({ source_type: null }).source_type).toBeNull();
  });

  it("filtro: empresa so ve entrega de empresa do seu source_id", () => {
    expect(isDeliveryRideOfSource(ride(), "business", "biz1")).toBe(true);
    expect(isDeliveryRideOfSource(ride(), "business", "outra")).toBe(false);
    expect(
      isDeliveryRideOfSource(ride({ source_type: "gastronomy", source_id: "order1" }), "business", "biz1"),
    ).toBe(false);
    expect(
      isDeliveryRideOfSource(ride({ source_type: "gastronomy", source_id: "order1" }), "gastronomy", "order1"),
    ).toBe(true);
    expect(isDeliveryRideOfSource(ride({ ride_mode: "ride" }), "business", "biz1")).toBe(false);
    expect(isDeliveryRideOfSource(ride({ source_type: null }), "business", "biz1")).toBe(false);
    expect(isDeliveryRideOfSource(ride({ source_type: "passenger", source_id: null }), "passenger")).toBe(true);
  });

  it("fiacao: leitura pede source_type e useDelivery usa o filtro", () => {
    expect(RIDE_REQUEST_READ_SELECT).toContain("source_type");
    const hook = readFileSync(
      "src/modules/mobility/hooks/useDelivery.ts",
      "utf8",
    );
    expect(hook).toContain("isDeliveryRideOfSource(r, sourceType, sourceId)");
  });
});
