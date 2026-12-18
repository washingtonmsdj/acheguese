import { describe, expect, it } from "vitest";
import type { Business } from "../sections/types";
import { sortBusinesses } from "./presentation";

function business(id: string, rating: number): Business {
  return {
    id,
    name: id,
    category: "Outros",
    rating,
    reviews: 0,
    distance: "N/A",
    walkTime: "N/A",
    description: "",
    tags: [],
    premium: false,
    isOpen: false,
    openState: "closed",
    neighborRecs: 0,
    favoritesCount: 0,
    lastVisit: "",
    coords: { lat: 0, lng: 0 },
  };
}

describe("sortBusinesses rating fail-closed (onda 5)", () => {
  it("rating inválido (99, NaN, negativo, infinito) não lidera 'Melhor avaliados'", () => {
    const sorted = sortBusinesses(
      [
        business("invalido-99", 99),
        business("boa", 4.9),
        business("nan", Number.NaN),
        business("media", 3.5),
        business("negativa", -2),
        business("infinita", Number.POSITIVE_INFINITY),
      ],
      "rating",
    );
    expect(sorted.slice(0, 2).map((b) => b.id)).toEqual(["boa", "media"]);
    expect(sorted.slice(2).map((b) => b.id).sort()).toEqual(
      ["infinita", "invalido-99", "nan", "negativa"].sort(),
    );
  });

  it("relevância/recomendações também não premiam rating inválido no desempate", () => {
    for (const sortBy of ["relevance", "recommendations"] as const) {
      const sorted = sortBusinesses(
        [business("invalido-99", 99), business("boa", 4.9)],
        sortBy,
      );
      expect(sorted[0].id).toBe("boa");
    }
  });
});
