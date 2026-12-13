import { describe, expect, it } from "vitest";
import { parseFareMoney, resolveFareAmount, sumFareAmounts } from "../fareMoney";
import { toRideRequestContract } from "../RideRequestContractMapper";

describe("fare fail-closed (pagamentos/mappers onda11)", () => {
  it("dinheiro válido passa, DECIMAL string normaliza", () => {
    expect(parseFareMoney(25.5)).toBe(25.5);
    expect(parseFareMoney("25.50")).toBe(25.5);
    expect(parseFareMoney(0)).toBe(0);
  });

  it("negativo, NaN, >2 casas e lixo viram null, nunca soma", () => {
    expect(parseFareMoney(-10)).toBeNull();
    expect(parseFareMoney(Number.NaN)).toBeNull();
    expect(parseFareMoney(10.999)).toBeNull();
    expect(parseFareMoney("-5.00")).toBeNull();
    expect(parseFareMoney("abc")).toBeNull();
    expect(parseFareMoney(null)).toBeNull();
    expect(parseFareMoney(undefined)).toBeNull();
  });

  it("precedência única: final_price manda, actual_fare é fallback", () => {
    expect(resolveFareAmount(30, 25)).toBe(30);
    expect(resolveFareAmount(null, 25)).toBe(25);
    // final corrompido não apaga o legado válido nem entra negativo
    expect(resolveFareAmount(-30, 25)).toBe(25);
    expect(resolveFareAmount(-30, -25)).toBe(0);
  });

  it("soma ignora fare corrompido e fecha em centavos", () => {
    expect(
      sumFareAmounts([
        { final_price: 10.1, actual_fare: 99 },
        { final_price: -50, actual_fare: 20.2 },
        { final_price: null, actual_fare: null },
      ]),
    ).toBe(30.3);
  });

  it("mapper da corrida sanitiza suggested/final na raiz", () => {
    const ride = toRideRequestContract({
      id: "r1", passenger_profile_id: "p1", driver_profile_id: null,
      source_id: null, ride_mode: "ride", origin: "A", destination: "B",
      origin_lat: 0, origin_lng: 0, destination_lat: 0, destination_lng: 0,
      status: "completed", suggested_price: -15, final_price: 12.345,
      driver_assigned_at: null, passenger_boarded_at: null,
      payment_method: null, departure_time: null, observation: null,
      driver_accepted_at: null, started_at: null, completed_at: null,
      passenger_confirmed_at: null, cancelled_at: null,
      created_at: "2026-01-01", updated_at: "2026-01-01",
    } as never);
    expect(ride.suggested_price).toBeUndefined();
    expect(ride.estimated_price).toBeUndefined();
    expect(ride.final_price).toBeUndefined();
  });
});
