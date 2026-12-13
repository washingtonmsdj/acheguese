import { describe, expect, it } from "vitest";
import { compareNearbyRating, normalizeNearbyRating } from "./nearbyRating";

describe("normalizeNearbyRating", () => {
  it("turns invalid rating into 0 (sem avaliações), never invented", () => {
    for (const value of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -1, 0, 99]) {
      expect(normalizeNearbyRating(value)).toBe(0);
    }
  });

  it("keeps valid rating", () => {
    expect(normalizeNearbyRating(4.8)).toBe(4.8);
    expect(normalizeNearbyRating(5)).toBe(5);
  });
});

describe("compareNearbyRating", () => {
  it("sorts best first and NaN/absent last, deterministically", () => {
    const sorted = [Number.NaN, 3.5, undefined, 4.9, 99, 0].sort(
      compareNearbyRating,
    );
    expect(sorted).toEqual([4.9, 3.5, Number.NaN, 99, 0, undefined]);
  });
});
