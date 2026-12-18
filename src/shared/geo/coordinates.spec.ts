import { describe, expect, it } from "vitest";

import { isValidCoordinates, parseCoordinates } from "@/shared/geo/coordinates";

describe("parseCoordinates (SSOT, onda 306A empresas1)", () => {
  it("accepts a real pair and the WGS84 edges", () => {
    expect(parseCoordinates(-12.97, -38.5)).toEqual({ latitude: -12.97, longitude: -38.5 });
    expect(parseCoordinates(90, 180)).toEqual({ latitude: 90, longitude: 180 });
    expect(parseCoordinates(-90, -180)).toEqual({ latitude: -90, longitude: -180 });
  });

  it("accepts a single zero axis (equator / prime meridian are real places)", () => {
    expect(parseCoordinates(0, -38.5)).toEqual({ latitude: 0, longitude: -38.5 });
    expect(parseCoordinates(-12.97, 0)).toEqual({ latitude: -12.97, longitude: 0 });
  });

  it("rejects the (0,0) sentinel instead of placing the business in the ocean", () => {
    expect(parseCoordinates(0, 0)).toBeNull();
    expect(isValidCoordinates(0, 0)).toBe(false);
  });

  it("rejects finite but out-of-range pairs (e.g. 999) atomically", () => {
    expect(parseCoordinates(999, -38.5)).toBeNull();
    expect(parseCoordinates(-12.97, 999)).toBeNull();
    expect(parseCoordinates(-90.0001, 0)).toBeNull();
    expect(parseCoordinates(0, 180.0001)).toBeNull();
  });

  it("rejects NaN, Infinity, strings and half-pairs without coercion", () => {
    expect(parseCoordinates(Number.NaN, -38.5)).toBeNull();
    expect(parseCoordinates(-12.97, Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseCoordinates("-12.97", -38.5)).toBeNull();
    expect(parseCoordinates("", "")).toBeNull();
    expect(parseCoordinates(-12.97, null)).toBeNull();
    expect(parseCoordinates(undefined, -38.5)).toBeNull();
    expect(isValidCoordinates(-12.97, -38.5)).toBe(true);
  });
});

