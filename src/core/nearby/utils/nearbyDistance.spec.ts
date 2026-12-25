import { describe, expect, it } from "vitest";
import {
  compareNearbyDistance,
  formatNearbyDistance,
  normalizeNearbyCoordinates,
  normalizeNearbyDistanceMeters,
} from "./nearbyDistance";

describe("nearbyDistance", () => {
  it("unknown distance never becomes zero", () => {
    for (const value of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(normalizeNearbyDistanceMeters(value)).toBeNull();
      expect(formatNearbyDistance(value)).toBe("Distância não informada");
    }
  });

  it("zero is distance from the user reference, not 'no território'", () => {
    expect(normalizeNearbyDistanceMeters(0)).toBe(0);
    expect(formatNearbyDistance(0)).toBe("0 m");
    expect(formatNearbyDistance(350)).toBe("350 m");
    expect(formatNearbyDistance(1500)).toBe("1,5 km");
  });

  it("sorts unknown distance last, never as closest", () => {
    const sorted = [null, 900, 0, 300].sort(compareNearbyDistance);
    expect(sorted).toEqual([0, 300, 900, null]);
  });

  it("accepts only proven coordinates as a search center", () => {
    expect(normalizeNearbyCoordinates(-12.97, -38.5)).toEqual({
      latitude: -12.97,
      longitude: -38.5,
    });
    expect(normalizeNearbyCoordinates("-12.97", "-38.5")).toEqual({
      latitude: -12.97,
      longitude: -38.5,
    });
    // Number(null)/Number("") fabricariam 0: centro inventado é rejeitado.
    for (const [lat, lng] of [
      [null, -38.5],
      ["", -38.5],
      [undefined, undefined],
      [0, 0],
      [91, 0],
      [0, 181],
      [true, -38.5],
      [Number.NaN, -38.5],
    ] as const) {
      expect(normalizeNearbyCoordinates(lat, lng)).toBeNull();
    }
  });
});
