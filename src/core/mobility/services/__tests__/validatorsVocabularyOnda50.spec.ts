/**
 * Onda 50 — validators.ts nao mantem vocabulario paralelo.
 *
 * VALID_RIDE_STATUSES / VALID_RIDE_MODES e os tipos RideStatus/RideMode
 * de validators.ts derivam do SSOT (RIDE_STATUS / RIDE_MODE em
 * mobility.constants, re-exportados por @/core/mobility/constants).
 * Antes: 'searching' e 'shared' eram aceitos sem existir no SSOT, e
 * 14 status reais do SSOT eram rejeitados por isValidUpdateRideData /
 * validateRideStatus.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { RIDE_MODE, RIDE_STATUS } from "@/core/mobility/constants";
import {
  VALID_RIDE_MODES,
  VALID_RIDE_STATUSES,
  isValidRideMode,
  isValidRideStatus,
  isValidUpdateRideData,
  validateRideStatus,
} from "../validators";

describe("onda50 validators vocabulary SSOT", () => {
  it("VALID_RIDE_MODES e exatamente o SSOT RIDE_MODE (sem 'shared')", () => {
    expect([...VALID_RIDE_MODES]).toEqual(Object.values(RIDE_MODE));
    expect(VALID_RIDE_MODES).not.toContain("shared");
  });

  it("isValidRideMode aceita so o vocabulario do SSOT", () => {
    expect(isValidRideMode("ride")).toBe(true);
    expect(isValidRideMode("motoboy")).toBe(true);
    for (const bad of ["shared", "delivery", "MOTOBOY", "", null, undefined, 42]) {
      expect(isValidRideMode(bad)).toBe(false);
    }
  });

  it("VALID_RIDE_STATUSES e exatamente o SSOT RIDE_STATUS (sem 'searching')", () => {
    expect([...VALID_RIDE_STATUSES]).toEqual(Object.values(RIDE_STATUS));
    expect(VALID_RIDE_STATUSES).not.toContain("searching");
  });

  it("isValidRideStatus aceita todos os status do SSOT e rejeita fora dele", () => {
    for (const status of Object.values(RIDE_STATUS)) {
      expect(isValidRideStatus(status)).toBe(true);
    }
    for (const bad of ["searching", "driver_found", "", null, undefined, 42]) {
      expect(isValidRideStatus(bad)).toBe(false);
    }
  });

  it("isValidUpdateRideData nao rejeita status real do SSOT nem aceita 'searching'", () => {
    expect(isValidUpdateRideData({ status: "driver_on_the_way" })).toBe(true);
    expect(isValidUpdateRideData({ status: "failed_delivery" })).toBe(true);
    expect(isValidUpdateRideData({ status: "searching" })).toBe(false);
  });

  it("validateRideStatus devolve status do SSOT e lanca fora dele", () => {
    expect(validateRideStatus("expired")).toBe("expired");
    expect(() => validateRideStatus("searching")).toThrow();
  });
});
