import { describe, expect, it } from "vitest";

import { getPhysicalBusinessCoordinates } from "./physicalBusinessCoordinates";

describe("getPhysicalBusinessCoordinates (onda 306A empresas1)", () => {
  const business = (latitude: number | null, longitude: number | null) => ({
    address: { latitude, longitude },
  });

  it("returns the canonical address pair when it is real", () => {
    expect(getPhysicalBusinessCoordinates(business(-12.97, -38.5))).toEqual({
      latitude: -12.97,
      longitude: -38.5,
    });
  });

  it("returns null for out-of-range or (0,0) so the address/territory fallback can win", () => {
    expect(getPhysicalBusinessCoordinates(business(999, -38.5))).toBeNull();
    expect(getPhysicalBusinessCoordinates(business(-12.97, -999))).toBeNull();
    expect(getPhysicalBusinessCoordinates(business(0, 0))).toBeNull();
  });

  it("returns null for a half-pair or missing address", () => {
    expect(getPhysicalBusinessCoordinates(business(-12.97, null))).toBeNull();
    expect(getPhysicalBusinessCoordinates({})).toBeNull();
  });
});
