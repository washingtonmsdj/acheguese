import { describe, expect, it } from "vitest";
import { resolveLandingCardRating } from "./presentation";

describe("resolveLandingCardRating (onda 342A)", () => {
  it("nota só com par provado: média em (0,5] e contagem inteira > 0", () => {
    expect(resolveLandingCardRating({ rating: 4.8, reviews: 12 })).toEqual({
      kind: "rated",
      rating: 4.8,
      reviews: 12,
    });
  });

  it("nota stale com 0 avaliações não vira reputação", () => {
    expect(resolveLandingCardRating({ rating: 4.8, reviews: 0 })).toEqual({
      kind: "none",
    });
    expect(resolveLandingCardRating({ rating: 0, reviews: 0 })).toEqual({
      kind: "none",
    });
  });

  it("contagem provada sem média válida não é negada como 'sem avaliações'", () => {
    for (const rating of [0, Number.NaN, 99, -1, Number.POSITIVE_INFINITY]) {
      expect(resolveLandingCardRating({ rating, reviews: 3 })).toEqual({
        kind: "count-only",
        reviews: 3,
      });
    }
  });

  it("contagem inválida é desconhecida (erro ≠ vazio), nunca exibida crua", () => {
    for (const reviews of [-3, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(resolveLandingCardRating({ rating: 4.8, reviews })).toEqual({
        kind: "unknown",
      });
    }
  });
});
