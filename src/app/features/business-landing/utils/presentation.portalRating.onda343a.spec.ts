import { describe, expect, it } from "vitest";
import type { Business as CoreBusiness } from "@/core/business/types/Business";
import {
  normalizeRealBusinessEntry,
  resolveLandingCardRating,
} from "./presentation";

/**
 * Pipeline do preview do TerritoryPortalPage (onda 343A):
 * useBusinessList -> normalizeRealBusinessEntry -> card/marcador.
 * O mapper normaliza a média, mas deixa `total_reviews || 0` cru;
 * a nota exibida precisa do par provado (média + contagem).
 */
function portalEntry(rating: number, totalReviews: number) {
  return normalizeRealBusinessEntry({
    id: "biz-1",
    name: "Loja",
    category: "Outros",
    rating,
    total_reviews: totalReviews,
  } as CoreBusiness);
}

describe("nota do preview do portal territorial (onda 343A)", () => {
  it("par provado exibe média e contagem", () => {
    expect(resolveLandingCardRating(portalEntry(4.8, 12))).toEqual({
      kind: "rated",
      rating: 4.8,
      reviews: 12,
    });
  });

  it("nota stale com 0 avaliações não vira reputação no portal", () => {
    expect(resolveLandingCardRating(portalEntry(4.8, 0))).toEqual({
      kind: "none",
    });
  });

  it("contagem provada sem média válida não é negada", () => {
    for (const rating of [0, 99, Number.NaN]) {
      expect(resolveLandingCardRating(portalEntry(rating, 3))).toEqual({
        kind: "count-only",
        reviews: 3,
      });
    }
  });

  it("contagem inválida é desconhecida, nunca exibida crua nem como zero", () => {
    for (const totalReviews of [-3, 2.5, Number.POSITIVE_INFINITY]) {
      expect(resolveLandingCardRating(portalEntry(4.8, totalReviews))).toEqual({
        kind: "unknown",
      });
    }
  });
});
