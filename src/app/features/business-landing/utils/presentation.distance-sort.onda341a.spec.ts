import { describe, expect, it } from "vitest";
import type { Business } from "../sections/types";
import {
  formatDistanceLabel,
  hasProvenDistance,
  provenDistanceMeters,
  sortBusinesses,
} from "./presentation";

function business(id: string, partial: Partial<Business> = {}): Business {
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
    ...partial,
  };
}

describe("sortBusinesses distance só com distância provada (onda 341A)", () => {
  it("negativa/NaN/infinita/string arbitrária/tipo errado não lidera nem ordena como provada", () => {
    const sorted = sortBusinesses(
      [
        business("negativa", { distanceMeters: -1500 }),
        business("nan", { distanceMeters: Number.NaN }),
        business("infinita", { distanceMeters: Number.POSITIVE_INFINITY }),
        business("texto", { distance: "perto de você" }),
        business("texto-negativo", { distance: "-5 km" }),
        business("tipo-errado", {
          distanceMeters: "100" as unknown as number,
        }),
        business("sem-distancia"),
        business("longe", { distanceMeters: 5000 }),
        business("perto", { distanceMeters: 300 }),
      ],
      "distance",
    );

    expect(sorted.slice(0, 2).map((b) => b.id)).toEqual(["perto", "longe"]);
    // Sem prova: depois das provadas, na ordem original (estável, sem
    // inventar proximidade entre elas).
    expect(sorted.slice(2).map((b) => b.id)).toEqual([
      "negativa",
      "nan",
      "infinita",
      "texto",
      "texto-negativo",
      "tipo-errado",
      "sem-distancia",
    ]);
  });

  it("string canônica prova e intercala com numérica; numérica inválida cai p/ string provada (SSOT do card)", () => {
    const sorted = sortBusinesses(
      [
        business("dois-km", { distance: "2 km" }),
        business("quinhentos-m", { distance: "500 m" }),
        business("um-km-numerico", { distanceMeters: 1000 }),
        business("invalido-com-string", {
          distanceMeters: -1,
          distance: "100 m",
        }),
        business("numerico-prioritario", {
          distanceMeters: 300,
          distance: "9 km",
        }),
      ],
      "distance",
    );

    expect(sorted.map((b) => b.id)).toEqual([
      "invalido-com-string",
      "numerico-prioritario",
      "quinhentos-m",
      "um-km-numerico",
      "dois-km",
    ]);
  });

  it("hasProvenDistance/formatDistanceLabel usam a mesma prova da ordenação", () => {
    const unproven = [
      business("negativa", { distanceMeters: -1 }),
      business("nan", { distanceMeters: Number.NaN }),
      business("texto", { distance: "perto de você" }),
      business("sem-distancia"),
    ];
    expect(hasProvenDistance(unproven)).toBe(false);
    expect(hasProvenDistance([])).toBe(false);
    for (const item of unproven) {
      expect(provenDistanceMeters(item)).toBeNull();
      expect(formatDistanceLabel(item)).toBeNull();
    }

    const proven = business("provada", { distance: "1,5 km" });
    expect(hasProvenDistance([...unproven, proven])).toBe(true);
    expect(provenDistanceMeters(proven)).toBe(1500);
    expect(formatDistanceLabel(proven)).toBe("1,5 km");
  });
});
