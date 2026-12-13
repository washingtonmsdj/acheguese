import { describe, expect, it } from "vitest";
import { matchesNearbySearch, normalizeNearbySearchText } from "./nearbySearch";

describe("nearbySearch", () => {
  it("finds accented names from an unaccented query", () => {
    expect(matchesNearbySearch("Farmácia São Cristóvão", "farmacia")).toBe(true);
    expect(matchesNearbySearch("Farmácia São Cristóvão", "sao cristovao")).toBe(true);
    expect(matchesNearbySearch("Padaria Pão Dourado", "PAO")).toBe(true);
  });

  it("also matches when the query carries the accent", () => {
    expect(matchesNearbySearch("Farmacia Popular", "farmácia")).toBe(true);
  });

  it("requires every term and treats empty query as match", () => {
    expect(matchesNearbySearch("Farmácia Popular", "farmacia centro")).toBe(false);
    expect(matchesNearbySearch("Farmácia Popular", "  ")).toBe(true);
    expect(normalizeNearbySearchText("  São   Cristóvão ")).toBe("sao cristovao");
  });
});
