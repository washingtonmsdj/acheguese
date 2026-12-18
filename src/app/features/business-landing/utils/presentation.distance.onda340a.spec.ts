import { describe, expect, it } from "vitest";
import type { Business } from "../sections/types";
import { formatDistanceLabel } from "./presentation";

function business(partial: Partial<Business>): Business {
  return {
    id: "b1",
    name: "Empresa",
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

describe("formatDistanceLabel só com distância provada (onda 340A)", () => {
  it("distanceMeters negativo/NaN/infinito não vira distância no card", () => {
    expect(formatDistanceLabel(business({ distanceMeters: -1500 }))).toBeNull();
    expect(formatDistanceLabel(business({ distanceMeters: Number.NaN }))).toBeNull();
    expect(
      formatDistanceLabel(business({ distanceMeters: Number.POSITIVE_INFINITY })),
    ).toBeNull();
  });

  it("string arbitrária não é ecoada como distância", () => {
    for (const distance of ["perto de você", "-5 km", "5", "N/A ", " n/a", "  ", ""]) {
      expect(formatDistanceLabel(business({ distance }))).toBeNull();
    }
  });

  it("distância provada formata canônica: metros abaixo de 1 km, km com vírgula acima", () => {
    expect(formatDistanceLabel(business({ distanceMeters: 0 }))).toBe("0 m");
    expect(formatDistanceLabel(business({ distanceMeters: 400 }))).toBe("400 m");
    expect(formatDistanceLabel(business({ distanceMeters: 1500 }))).toBe("1,5 km");
    expect(formatDistanceLabel(business({ distance: "500 m" }))).toBe("500 m");
    expect(formatDistanceLabel(business({ distance: "1,5 km" }))).toBe("1,5 km");
    expect(formatDistanceLabel(business({ distance: "0,4 km" }))).toBe("400 m");
  });

  it("distanceMeters inválido não mascara string provada, e provado tem prioridade", () => {
    expect(
      formatDistanceLabel(business({ distanceMeters: -1, distance: "2 km" })),
    ).toBe("2,0 km");
    expect(
      formatDistanceLabel(business({ distanceMeters: 300, distance: "2 km" })),
    ).toBe("300 m");
  });
});
