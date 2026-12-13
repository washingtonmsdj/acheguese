import { describe, expect, it } from "vitest";
import {
  compareNearbyDistance,
  formatNearbyDistance,
  formatNearbyTerritoryDistance,
  normalizeNearbyDistanceMeters,
} from "./nearbyDistance";

describe("nearbyDistance", () => {
  it("unknown distance never becomes zero or 'No território'", () => {
    for (const value of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      expect(normalizeNearbyDistanceMeters(value)).toBeNull();
      expect(formatNearbyDistance(value)).toBe("Distância não informada");
      expect(formatNearbyTerritoryDistance(value)).toBe("Distância não informada");
    }
  });

  it("keeps a real zero and formats valid distances", () => {
    expect(normalizeNearbyDistanceMeters(0)).toBe(0);
    expect(formatNearbyDistance(0)).toBe("No território");
    expect(formatNearbyDistance(350)).toBe("350 m");
    expect(formatNearbyTerritoryDistance(1500)).toBe(
      "1,5 km do centro do território",
    );
  });

  it("sorts unknown distance last, never as closest", () => {
    const sorted = [null, 900, 0, 300].sort(compareNearbyDistance);
    expect(sorted).toEqual([0, 300, 900, null]);
  });
});
