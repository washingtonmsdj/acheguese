import { describe, expect, it } from "vitest";
import { matchesBusinessSearch } from "./businessHelpers";
import type { Business } from "../sections/types";

const business: Business = {
  id: "b1",
  name: "Farmácia Conceição",
  category: "saude",
  subcategoria: "Drogaria",
  rating: 0,
  reviews: 0,
  distance: "N/A",
  walkTime: "N/A",
  description: "Remédios e perfumaria",
  tags: ["WhatsApp"],
  premium: false,
  isOpen: true,
  neighborRecs: 0,
  favoritesCount: 0,
  lastVisit: "",
  coords: { lat: 0, lng: 0 },
  geographic_path: "brasil/bahia/salvador/vila-conceicao",
  especialidades: ["Manipulação"],
};

describe("matchesBusinessSearch (onda321a)", () => {
  it("casa sem acento/caixa com nome acentuado", () => {
    expect(matchesBusinessSearch(business, "farmacia")).toBe(true);
    expect(matchesBusinessSearch(business, "CONCEIÇÃO")).toBe(true);
  });

  it("não descarta match de bairro vindo do servidor (geographic_path)", () => {
    expect(matchesBusinessSearch(business, "vila conceicao")).toBe(true);
    expect(matchesBusinessSearch(business, "salvador")).toBe(true);
  });

  it("casa subcategoria/especialidade/descrição, termos em campos distintos", () => {
    expect(matchesBusinessSearch(business, "drogaria manipulacao")).toBe(true);
    expect(matchesBusinessSearch(business, "perfumaria")).toBe(true);
  });

  it("termo ausente não casa; busca vazia casa tudo", () => {
    expect(matchesBusinessSearch(business, "padaria")).toBe(false);
    expect(matchesBusinessSearch(business, "  ")).toBe(true);
    expect(matchesBusinessSearch(business, "")).toBe(true);
  });
});
