import { describe, expect, it } from "vitest";
import {
  provenReviewCount,
  resolvePublicCardRating,
} from "./publicCardRating";

describe("resolvePublicCardRating (onda 328A)", () => {
  it("sem avaliações não inventa nota 0.0", () => {
    expect(resolvePublicCardRating(0, 0)).toEqual({
      kind: "none",
      label: "Sem avaliações",
      filledStars: 0,
    });
    // Nota stale sem contagem provada também não vira reputação.
    expect(resolvePublicCardRating(4.9, 0).kind).toBe("none");
  });

  it("par provado exibe nota e contagem com singular correto", () => {
    expect(resolvePublicCardRating(4.94, 1)).toEqual({
      kind: "rated",
      label: "4.9 (1 avaliação)",
      filledStars: 4,
    });
    expect(resolvePublicCardRating(5, 30).label).toBe("5.0 (30 avaliações)");
  });

  it("contagem provada sem nota válida não nega as avaliações nem inventa 0.0", () => {
    for (const rating of [0, Number.NaN, Number.POSITIVE_INFINITY, -1, 5.5, null, undefined]) {
      expect(resolvePublicCardRating(rating, 12)).toEqual({
        kind: "count-only",
        label: "12 avaliações",
        filledStars: 0,
      });
    }
  });

  it("contagem inválida é desconhecida, nunca zero nem NaN exibido", () => {
    for (const count of [Number.NaN, Number.POSITIVE_INFINITY, -3, 2.5, null, undefined]) {
      const display = resolvePublicCardRating(4.5, count);
      expect(display.kind).toBe("unavailable");
      expect(display.label).not.toMatch(/NaN|Infinity|-3|2\.5/);
      expect(display.filledStars).toBe(0);
    }
  });

  it("provenReviewCount só aceita inteiro finito >= 0", () => {
    expect(provenReviewCount(0)).toBe(0);
    expect(provenReviewCount(7)).toBe(7);
    expect(provenReviewCount(Number.NaN)).toBeNull();
    expect(provenReviewCount(-1)).toBeNull();
    expect(provenReviewCount(1.5)).toBeNull();
    expect(provenReviewCount(null)).toBeNull();
  });
});
