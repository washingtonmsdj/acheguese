import { beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentLocation = vi.hoisted(() => vi.fn());

vi.mock("@/shared/services/GeolocationService", () => ({
  GeolocationService: { getCurrentLocation, checkPermission: vi.fn() },
  isGeolocationPermissionDeniedError: () => false,
}));
vi.mock("../stores/LocationContextStore", () => ({
  locationContextStore: { getActiveTerritory: () => null },
}));

import { userLocationResolver } from "./UserLocationResolver";
import type { Location } from "../types";

function territory(metadata: Record<string, unknown>): Location {
  return {
    id: "loc-1",
    name: "Território Teste",
    metadata,
  } as unknown as Location;
}

const validTerritory = territory({
  center_latitude: -12.97,
  center_longitude: -38.5,
});

describe("UserLocationResolver fail-closed (onda 301B)", () => {
  beforeEach(() => getCurrentLocation.mockReset());

  it.each([
    ["latitude vazia", { center_latitude: "", center_longitude: -38.5 }],
    ["latitude null", { center_latitude: null, center_longitude: -38.5 }],
    ["latitude boolean", { center_latitude: true, center_longitude: -38.5 }],
    ["longitude vazia", { center_latitude: -12.97, center_longitude: "  " }],
    ["fora do WGS84", { center_latitude: -112.97, center_longitude: -38.5 }],
    ["NaN", { center_latitude: Number.NaN, center_longitude: -38.5 }],
  ])("centro territorial inválido (%s) não vira posição do território", (_label, metadata) => {
    const result = userLocationResolver.resolveFromTerritory(territory(metadata));
    expect(result.locationId).toBeNull();
    expect(result.locationName).not.toBe("Território Teste");
  });

  it("centro territorial válido (número ou string numérica) é usado", () => {
    expect(userLocationResolver.resolveFromTerritory(validTerritory)).toMatchObject({
      latitude: -12.97,
      longitude: -38.5,
      locationId: "loc-1",
    });
    expect(
      userLocationResolver.resolveFromTerritory(
        territory({ center_latitude: "-12.97", center_longitude: "-38.5" }),
      ),
    ).toMatchObject({ latitude: -12.97, longitude: -38.5, locationId: "loc-1" });
  });

  it.each([
    ["fora do WGS84", { latitude: 999, longitude: -38.5, accuracy: 10 }],
    ["NaN", { latitude: Number.NaN, longitude: -38.5, accuracy: 10 }],
    ["accuracy negativa", { latitude: -12.97, longitude: -38.5, accuracy: -1 }],
    ["accuracy infinita", { latitude: -12.97, longitude: -38.5, accuracy: Infinity }],
  ])("GPS inválido (%s) cai para o território, nunca é apresentado como GPS", async (_label, coords) => {
    getCurrentLocation.mockResolvedValue({ coords, source: "gps", isHighAccuracy: true });
    const result = await userLocationResolver.resolve({ territoryLocation: validTerritory });
    expect(result.source).toBe("territory_center");
    expect(result.locationId).toBe("loc-1");
  });

  it("GPS válido segue como GPS", async () => {
    getCurrentLocation.mockResolvedValue({
      coords: { latitude: -12.97, longitude: -38.5, accuracy: 10 },
      source: "gps",
      isHighAccuracy: true,
    });
    const result = await userLocationResolver.resolve({ territoryLocation: validTerritory });
    expect(result).toMatchObject({ source: "gps", latitude: -12.97, confidence: "high" });
  });

  it("isGoodForProximity exige WGS84 e accuracy finita não-negativa", () => {
    const base = {
      entityType: "user_gps" as const,
      source: "gps" as const,
      latitude: -12.97,
      longitude: -38.5,
      accuracy: 10,
      locationId: null,
      locationName: null,
      confidence: "high" as const,
    };
    expect(userLocationResolver.isGoodForProximity(base)).toBe(true);
    expect(userLocationResolver.isGoodForProximity({ ...base, latitude: 999 })).toBe(false);
    expect(userLocationResolver.isGoodForProximity({ ...base, accuracy: -1 })).toBe(false);
    expect(userLocationResolver.isGoodForProximity({ ...base, accuracy: Number.NaN })).toBe(false);
  });
});
