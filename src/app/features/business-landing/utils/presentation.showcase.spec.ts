import { describe, expect, it } from "vitest";
import type { Business } from "../sections/types";
import {
  buildBusinessHighlights,
  matchesBusinessShowcaseSearch,
} from "./presentation";

function business(overrides: Partial<Business> = {}): Business {
  return {
    id: "b1",
    name: "Açaí da Praça",
    category: "alimentacao",
    subcategoria: "Açaíteria",
    rating: 0,
    reviews: 0,
    distance: "N/A",
    walkTime: "N/A",
    description: "Açaí artesanal com granola",
    tags: ["Entrega"],
    premium: false,
    isOpen: false,
    neighborRecs: 0,
    favoritesCount: 0,
    lastVisit: "",
    coords: { lat: 0, lng: 0 },
    especialidades: ["Cupuaçu"],
    geographic_path: "bahia/salvador/pituba",
    ...overrides,
  };
}

describe("buildBusinessHighlights honesto (onda 279)", () => {
  it("sem recomendação, selo ou data: nenhum destaque rotulado", () => {
    expect(buildBusinessHighlights([business()])).toEqual([]);
    expect(buildBusinessHighlights([])).toEqual([]);
  });

  it("não chama de verificada/recomendada quem não tem o sinal", () => {
    const highlights = buildBusinessHighlights([
      business({ id: "sem-sinal" }),
      business({ id: "recomendada", neighborRecs: 3 }),
    ]);
    expect(highlights.map((h) => h.label)).toEqual(["Mais recomendada"]);
    expect(highlights[0].business.id).toBe("recomendada");
    expect(highlights[0].description).toContain("3 recomendações");
  });

  it("verificada só com selo; nova só com data válida (inválida não envenena)", () => {
    const highlights = buildBusinessHighlights([
      business({ id: "data-invalida", createdAt: "não-é-data" }),
      business({
        id: "verificada-nova",
        is_verified: true,
        createdAt: "2026-12-01T00:00:00.000Z",
      }),
      business({ id: "antiga", createdAt: "2020-01-01T00:00:00.000Z" }),
    ]);
    const byLabel = new Map(highlights.map((h) => [h.label, h.business.id]));
    expect(byLabel.get("Verificada")).toBe("verificada-nova");
    // mesma empresa já usada no destaque anterior não repete
    expect(byLabel.get("Nova no bairro")).toBe("antiga");
  });
});

describe("matchesBusinessShowcaseSearch (onda 279)", () => {
  it("acento-insensível nos dois sentidos", () => {
    expect(matchesBusinessShowcaseSearch(business(), "acai")).toBe(true);
    expect(matchesBusinessShowcaseSearch(business(), "AÇAÍ")).toBe(true);
    expect(
      matchesBusinessShowcaseSearch(business({ name: "Padaria Sol" }), "pão"),
    ).toBe(false);
  });

  it("cobre subcategoria, especialidades, tags e território", () => {
    expect(matchesBusinessShowcaseSearch(business(), "acaíteria")).toBe(true);
    expect(matchesBusinessShowcaseSearch(business(), "cupuacu")).toBe(true);
    expect(matchesBusinessShowcaseSearch(business(), "entrega")).toBe(true);
    expect(matchesBusinessShowcaseSearch(business(), "pituba")).toBe(true);
    expect(matchesBusinessShowcaseSearch(business(), "inexistente")).toBe(false);
    expect(matchesBusinessShowcaseSearch(business(), "  ")).toBe(true);
  });
});
