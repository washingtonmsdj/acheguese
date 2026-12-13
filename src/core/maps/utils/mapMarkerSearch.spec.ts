import { describe, expect, it } from "vitest";
import {
  compareMapMarkerRating,
  getMapMarkerRating,
  getMapMarkerReviewCount,
  matchesMapMarkerSearch,
  normalizeMapMarkerScore,
} from "./mapMarkerSearch";

describe("matchesMapMarkerSearch", () => {
  it("acha sem acento e com todos os termos", () => {
    expect(matchesMapMarkerSearch(["Farmácia São Cristóvão", "Saúde"], "farmacia sao")).toBe(true);
    expect(matchesMapMarkerSearch(["Farmácia"], "padaria")).toBe(false);
    expect(matchesMapMarkerSearch(["Farmácia"], "  ")).toBe(true);
  });
});

describe("getMapMarkerRating", () => {
  it("rating inválido vira null, nunca reputação inventada", () => {
    for (const rating of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0, 99, "4.9", undefined]) {
      expect(getMapMarkerRating({ rating })).toBeNull();
    }
    expect(getMapMarkerRating({ rating: 4.8 })).toBe(4.8);
    expect(getMapMarkerRating(undefined)).toBeNull();
  });

  it("review_count só inteiro positivo finito", () => {
    expect(getMapMarkerReviewCount({ review_count: 12 })).toBe(12);
    for (const review_count of [Number.NaN, -3, 0, 2.5, "12"]) {
      expect(getMapMarkerReviewCount({ review_count })).toBeNull();
    }
  });
});

describe("compareMapMarkerRating / normalizeMapMarkerScore", () => {
  it("ordena melhor primeiro, inválido no fim, sem NaN no comparador", () => {
    const markers = [
      { metadata: { rating: Number.NaN } },
      { metadata: { rating: 3.5 } },
      { metadata: { rating: 99 } },
      { metadata: { rating: 4.9 } },
      {},
    ];
    expect([...markers].sort(compareMapMarkerRating).map((m) => m.metadata?.rating)).toEqual([
      4.9, 3.5, Number.NaN, 99, undefined,
    ]);
  });

  it("score inválido vira 0", () => {
    expect(normalizeMapMarkerScore(7)).toBe(7);
    expect(normalizeMapMarkerScore(Number.NaN)).toBe(0);
    expect(normalizeMapMarkerScore(undefined)).toBe(0);
  });
});
