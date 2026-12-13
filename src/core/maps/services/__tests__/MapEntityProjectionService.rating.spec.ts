import { describe, expect, it } from "vitest";
import { MapEntityProjectionService } from "../MapEntityProjectionService";

const projection = new MapEntityProjectionService();
const base = {
  id: "business-1",
  name: "Padaria Central",
  latitude: -12.9714,
  longitude: -38.5014,
};

function score(extra: Record<string, unknown>): number {
  const marker = projection.projectEntity({ ...base, ...extra }, "business", {
    calculateScore: true,
  });
  return marker?.score ?? Number.NaN;
}

describe("MapEntityProjectionService score fail-closed (onda 6)", () => {
  it("rating inválido não premia score nem gera NaN", () => {
    expect(score({ rating: 99 })).toBe(0);
    expect(score({ rating: Number.POSITIVE_INFINITY })).toBe(0);
    expect(score({ rating: Number.NaN })).toBe(0);
    expect(score({ rating: -3 })).toBe(0);
    expect(score({ rating: "5" })).toBe(0);
  });

  it("rating válido segue pontuando e premium+verificado vence rating falso", () => {
    expect(score({ rating: 4.5 })).toBe(45);
    expect(
      score({ is_premium: true, is_verified: true, rating: 5 }),
    ).toBeGreaterThan(score({ rating: 99 }));
  });

  it("review_count inválido não subtrai nem gera NaN; válido tem teto", () => {
    expect(score({ review_count: -100 })).toBe(0);
    expect(score({ review_count: Number.NaN })).toBe(0);
    expect(score({ review_count: 500 })).toBe(50);
  });

  it("metadata não propaga rating/review_count crus inválidos", () => {
    const marker = projection.projectEntity(
      { ...base, rating: 99, review_count: -2 },
      "business",
      { includeMetadata: true },
    );
    expect(marker?.metadata?.rating).toBe(0);
    expect(marker?.metadata?.review_count).toBe(0);
  });
});
