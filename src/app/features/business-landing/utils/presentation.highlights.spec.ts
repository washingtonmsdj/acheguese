import { describe, expect, it } from "vitest";
import type { Business } from "../sections/types";
import { buildBusinessHighlights } from "./presentation";

function business(id: string, overrides: Partial<Business> = {}): Business {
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
    ...overrides,
  };
}

describe("buildBusinessHighlights fail-closed (onda 336A)", () => {
  it("sem predicado provado não inventa selo: nenhum destaque", () => {
    const highlights = buildBusinessHighlights([
      business("sem-recs", { is_verified: false }),
      business("tambem-sem", { is_verified: undefined }),
    ]);
    expect(highlights).toEqual([]);
  });

  it("valores inválidos não provam destaque (NaN/Infinity/negativo, data inválida/futura)", () => {
    const highlights = buildBusinessHighlights([
      business("recs-nan", { neighborRecs: Number.NaN, createdAt: "não-é-data" }),
      business("recs-infinita", {
        neighborRecs: Number.POSITIVE_INFINITY,
        createdAt: "2999-01-01T00:00:00.000Z",
      }),
      business("recs-negativa", { neighborRecs: -3, createdAt: "" }),
    ]);
    expect(highlights).toEqual([]);
  });

  it("só emite o destaque cujo predicado está provado", () => {
    const highlights = buildBusinessHighlights([
      business("verificada", { is_verified: true }),
      business("comum"),
    ]);
    expect(highlights.map((h) => [h.label, h.business.id])).toEqual([
      ["Verificada", "verificada"],
    ]);
  });

  it("emite os três destaques quando cada predicado está provado", () => {
    const highlights = buildBusinessHighlights([
      business("recomendada", { neighborRecs: 7 }),
      business("verificada", { is_verified: true }),
      business("nova", { createdAt: "2026-12-01T12:00:00.000Z" }),
    ]);
    expect(highlights.map((h) => [h.label, h.business.id])).toEqual([
      ["Mais recomendada", "recomendada"],
      ["Verificada", "verificada"],
      ["Nova no bairro", "nova"],
    ]);
  });

  it("'Mais recomendada' é o maior neighborRecs finito, ignorando Infinity", () => {
    const highlights = buildBusinessHighlights([
      business("infinita", { neighborRecs: Number.POSITIVE_INFINITY }),
      business("cinco", { neighborRecs: 5 }),
      business("duas", { neighborRecs: 2 }),
    ]);
    expect(highlights.map((h) => [h.label, h.business.id])).toEqual([
      ["Mais recomendada", "cinco"],
    ]);
  });

  it("empresa já destacada não bloqueia o próximo elegível do selo seguinte", () => {
    const highlights = buildBusinessHighlights([
      business("topo", {
        neighborRecs: 9,
        is_verified: true,
        createdAt: "2026-12-10T12:00:00.000Z",
      }),
      business("segunda-verificada", { is_verified: true }),
      business("segunda-nova", { createdAt: "2026-12-05T12:00:00.000Z" }),
    ]);
    expect(highlights.map((h) => [h.label, h.business.id])).toEqual([
      ["Mais recomendada", "topo"],
      ["Verificada", "segunda-verificada"],
      ["Nova no bairro", "segunda-nova"],
    ]);
  });
});
