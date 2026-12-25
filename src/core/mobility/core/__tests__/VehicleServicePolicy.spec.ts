import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  canVehicleCarryPassengers,
  getVehicleTypesForService,
  PASSENGER_VEHICLE_REQUIRED_MESSAGE,
} from "@/core/mobility/core/VehicleServicePolicy";
import {
  DRIVER_VEHICLE_TYPES,
  validateDriverRegistrationInput,
  type DriverRegistrationInput,
} from "@/core/mobility/utils/driverRegistration";

const read = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8");

const motoboy: DriverRegistrationInput = {
  name: "Pessoa Teste",
  licenseNumber: "12345678900",
  licenseCategory: "A",
  licenseExpiry: "2099-01-01",
  licenseState: "BA",
  vehicleType: "motorcycle",
  vehiclePlate: "ABC1D23",
  vehicleModel: "CG 160",
  vehicleYear: 2024,
  vehicleColor: "Preta",
};

describe("moto só faz entrega", () => {
  it("libera passageiro só para carro e falha fechado sem veículo", () => {
    for (const type of DRIVER_VEHICLE_TYPES) {
      expect(canVehicleCarryPassengers(type)).toBe(type === "car");
    }
    for (const type of [null, undefined, "", "Car", "moto"]) {
      expect(canVehicleCarryPassengers(type)).toBe(false);
    }
  });

  it("entrega aceita moto; passageiro não", () => {
    expect(getVehicleTypesForService("entrega")).toContain("motorcycle");
    expect(getVehicleTypesForService("passageiro")).toEqual(["car"]);
  });

  it("recusa cadastro de moto para passageiro, inclusive sem modo explícito", () => {
    expect(() => validateDriverRegistrationInput(motoboy)).toThrow(
      PASSENGER_VEHICLE_REQUIRED_MESSAGE,
    );
    expect(() =>
      validateDriverRegistrationInput({
        ...motoboy,
        capabilities: { can_do_rides: true, can_do_delivery: false },
      }),
    ).toThrow(PASSENGER_VEHICLE_REQUIRED_MESSAGE);
    expect(() =>
      validateDriverRegistrationInput({
        ...motoboy,
        capabilities: { can_do_rides: false, can_do_delivery: true },
      }),
    ).not.toThrow();
  });

  it("o servidor é dono da regra: tabela, cadastro e despacho", () => {
    const migration = read(
      "supabase/migrations/20261222100000_motorcycle_delivery_only_invariant.sql",
    );
    expect(migration).toContain("BEFORE INSERT OR UPDATE ON public.driver_data");
    expect(migration).toContain("vehicle_type IS NOT DISTINCT FROM 'car'");
    expect(read("supabase/functions/mobility-rpc/index.ts")).toContain(
      'if (canDoRides && vehicleType !== "car")',
    );
    expect(read("supabase/functions/auto-dispatch-ride/index.ts")).toContain(
      ".eq('driver_data.vehicle_type', 'car')",
    );
  });
});
