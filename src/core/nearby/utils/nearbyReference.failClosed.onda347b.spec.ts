import { describe, expect, it } from "vitest";
import {
  createNearbyReference,
  parseNearbyReference,
} from "./nearbyReference";

const NOW = 1_700_000_000_000;
const valid = {
  type: "gps" as const,
  label: "Sua localização atual",
  latitude: -12.9714,
  longitude: -38.5014,
  savedAt: NOW,
};

describe("nearbyReference (onda347b sobre o tip com TTL)", () => {
  it("keeps a proven reference", () => {
    expect(parseNearbyReference(JSON.stringify(valid), NOW)).toEqual(valid);
    expect(
      createNearbyReference("gps", "  Pituba  ", valid.latitude, valid.longitude, NOW),
    ).toEqual({ ...valid, label: "Pituba" });
  });

  it("never affirms poisoned storage as GPS/address", () => {
    const poisoned: unknown[] = [
      null,
      "",
      "not-json",
      "null",
      "[]",
      { ...valid, type: "inventado" },
      { ...valid, label: "" },
      { ...valid, label: "   " },
      { ...valid, label: "undefined" },
      { ...valid, label: "NULL" },
      { ...valid, label: 123 },
      { ...valid, latitude: 999 },
      { ...valid, latitude: -90.1 },
      { ...valid, longitude: 180.1 },
      { ...valid, latitude: Number.NaN },
      { ...valid, longitude: Number.POSITIVE_INFINITY },
      { ...valid, latitude: "-12.97" },
      { ...valid, latitude: null },
      { ...valid, latitude: 0, longitude: 0 },
      { type: "gps", label: "Pituba" },
    ];
    for (const value of poisoned) {
      const raw = typeof value === "string" || value === null ? value : JSON.stringify(value);
      expect(parseNearbyReference(raw as string | null, NOW)).toBeNull();
    }
  });
});
