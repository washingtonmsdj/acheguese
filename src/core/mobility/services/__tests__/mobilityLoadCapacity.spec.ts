import { describe, expect, it } from "vitest";
import {
  MOBILITY_AVAILABLE_SEATS_MAX,
  MOBILITY_AVAILABLE_SEATS_MIN,
  MOBILITY_PASSENGER_COUNT_MAX,
  assertPassengerLoadFitsCapacity,
  isValidAvailableSeats,
  isValidPassengerCount,
  parseAvailableSeats,
} from "../../core/mobilityLoadCapacity";
import {
  MOBILITY_CREATION_AVAILABLE_SEATS_MAX,
  MOBILITY_CREATION_AVAILABLE_SEATS_MIN,
  resolveCreationAvailableSeats,
} from "../mobilityCreationInput";
import { rideRequestSchema } from "../../schemas/mobilitySchemas";
import { MOBILITY_CONSTANTS } from "../../types";

const form = {
  origin: "Centro",
  destination: "Praia",
  payment_method: "pix",
};

describe("SSOT carga x capacidade Mobilidade (onda277)", () => {
  it("limites unicos: criacao, constantes e SSOT concordam", () => {
    expect(MOBILITY_CREATION_AVAILABLE_SEATS_MIN).toBe(
      MOBILITY_AVAILABLE_SEATS_MIN,
    );
    expect(MOBILITY_CREATION_AVAILABLE_SEATS_MAX).toBe(
      MOBILITY_AVAILABLE_SEATS_MAX,
    );
    expect(MOBILITY_CONSTANTS.MAX_PASSENGERS).toBe(
      MOBILITY_PASSENGER_COUNT_MAX,
    );
    expect(resolveCreationAvailableSeats(undefined)).toBe(1);
    expect(resolveCreationAvailableSeats(8)).toBe(8);
    expect(() => resolveCreationAvailableSeats(9)).toThrow(/entre 1 e 8/);
  });

  it("carga cabe na capacidade; excedente bloqueia em PT", () => {
    expect(() => assertPassengerLoadFitsCapacity(1, 1)).not.toThrow();
    expect(() => assertPassengerLoadFitsCapacity(4, 8)).not.toThrow();
    expect(() => assertPassengerLoadFitsCapacity(4, 1)).toThrow(
      /excede os assentos disponíveis/,
    );
    expect(() => assertPassengerLoadFitsCapacity(2, 1)).toThrow(
      /excede os assentos disponíveis/,
    );
  });

  it("fail-closed: fracionario, texto, NaN e fora da faixa nao passam", () => {
    for (const value of [0, 5, 1.5, Number.NaN, "2", null, undefined]) {
      expect(isValidPassengerCount(value)).toBe(false);
      expect(() => assertPassengerLoadFitsCapacity(value, 4)).toThrow(
        /Número de passageiros/,
      );
    }
    for (const value of [0, 9, 2.5, Number.NaN, "4", null, undefined]) {
      expect(isValidAvailableSeats(value)).toBe(false);
      expect(() => assertPassengerLoadFitsCapacity(1, value)).toThrow(
        /Assentos disponíveis/,
      );
    }
  });

  it("leitura de capacidade: desconhecido e null, nunca 0 inventado", () => {
    expect(parseAvailableSeats(3)).toBe(3);
    for (const value of [null, undefined, 0, 9, "3", 1.5]) {
      expect(parseAvailableSeats(value)).toBeNull();
    }
  });

  it("schema do formulario cruza carga x capacidade quando declarada", () => {
    expect(
      rideRequestSchema.safeParse({ ...form, passenger_count: 4 }).success,
    ).toBe(true);
    expect(
      rideRequestSchema.safeParse({
        ...form,
        passenger_count: 2,
        available_seats: 2,
      }).success,
    ).toBe(true);
    const over = rideRequestSchema.safeParse({
      ...form,
      passenger_count: 4,
      available_seats: 1,
    });
    expect(over.success).toBe(false);
    if (!over.success) {
      expect(over.error.issues[0]?.path).toEqual(["passenger_count"]);
      expect(over.error.issues[0]?.message).toMatch(
        /excede os assentos disponíveis/,
      );
    }
    expect(
      rideRequestSchema.safeParse({ ...form, passenger_count: 5 }).success,
    ).toBe(false);
  });
});
