import { describe, expect, it } from "vitest";
import { isValidCoordinates } from "../../src/shared/validation";

describe("coordinate boundary", () => {
  it("treats zero coordinates as valid and rejects non-finite/out-of-range values", () => {
    expect(isValidCoordinates(0, 0)).toBe(true);
    expect(isValidCoordinates(-90, -180)).toBe(true);
    expect(isValidCoordinates(90, 180)).toBe(true);
    expect(isValidCoordinates(Number.NaN, 0)).toBe(false);
    expect(isValidCoordinates(0, Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidCoordinates(91, 0)).toBe(false);
    expect(isValidCoordinates(0, 181)).toBe(false);
  });
});