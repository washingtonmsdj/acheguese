import { describe, expect, it } from "vitest";
import type { Business } from "../sections/types";
import { sortBusinesses } from "./presentation";

function business(id: string, patch: Partial<Business> = {}): Business {
  return {
    id,
    name: id,
    category: "Outros",
    rating: 0,
    reviews: 0,
    distance: "N/A",
    walkTime: "N/A",
    description: "",
    tags: [],
    premium: false,
    isOpen: false,
    neighborRecs: 0,
    favoritesCount: 0,
    lastVisit: "",
    coords: { lat: 0, lng: 0 },
    ...patch,
  };
}

describe("sortBusinesses só ordena por fato provado (onda 338A)", () => {
  it("recomendações: NaN/Infinity/negativo não lideram nem instabilizam", () => {
    const sorted = sortBusinesses(
      [
        business("nan", { neighborRecs: Number.NaN, favoritesCount: 999 }),
        business("infinita", { neighborRecs: Number.POSITIVE_INFINITY }),
        business("negativa", { neighborRecs: -5 }),
        business("provada", { neighborRecs: 3 }),
        business("provada-menor", { neighborRecs: 1 }),
      ],
      "recommendations",
    );
    expect(sorted.slice(0, 2).map((b) => b.id)).toEqual([
      "provada",
      "provada-menor",
    ]);
    expect(sorted.slice(2).map((b) => b.id).sort()).toEqual(
      ["infinita", "nan", "negativa"].sort(),
    );
  });

  it("relevância: contagem não provada não passa na frente de provada", () => {
    const sorted = sortBusinesses(
      [
        business("infinita", {
          neighborRecs: Number.POSITIVE_INFINITY,
          reviews: Number.POSITIVE_INFINITY,
        }),
        business("provada", { neighborRecs: 2, reviews: 4 }),
      ],
      "relevance",
    );
    expect(sorted[0].id).toBe("provada");
  });

  it("melhor avaliadas: desempate por reviews não provado não lidera", () => {
    const sorted = sortBusinesses(
      [
        business("reviews-infinita", {
          rating: 4.5,
          reviews: Number.POSITIVE_INFINITY,
        }),
        business("provada", { rating: 4.5, reviews: 10 }),
      ],
      "rating",
    );
    expect(sorted[0].id).toBe("provada");
  });

  it("mais recentes: data futura/inválida/ausente não é a mais nova", () => {
    const sorted = sortBusinesses(
      [
        business("futura", { createdAt: "2999-01-01T00:00:00.000Z" }),
        business("invalida", { createdAt: "não-é-data" }),
        business("ausente"),
        business("recente-provada", {
          createdAt: "2026-12-01T00:00:00.000Z",
        }),
        business("antiga-provada", {
          createdAt: "2025-01-01T00:00:00.000Z",
        }),
      ],
      "recent",
    );
    expect(sorted.slice(0, 2).map((b) => b.id)).toEqual([
      "recente-provada",
      "antiga-provada",
    ]);
    expect(sorted.slice(2).map((b) => b.id).sort()).toEqual(
      ["ausente", "futura", "invalida"].sort(),
    );
  });
});
