import { describe, expect, it } from "vitest";
import { formatDistanceBadge } from "./distanceBadgeFormat";

describe("formatDistanceBadge", () => {
  it("never renders NaN, negative or missing distance as a number", () => {
    for (const value of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -500]) {
      expect(formatDistanceBadge(value)).toBe("Distância não informada");
    }
  });

  it("keeps valid formatting", () => {
    expect(formatDistanceBadge(0)).toBe("0 m");
    expect(formatDistanceBadge(500)).toBe("500 m");
    expect(formatDistanceBadge(1500)).toBe("1.5 km");
    expect(formatDistanceBadge(12300)).toBe("12 km");
  });
});
