import { describe, expect, it } from "vitest";
import { matchesAdminTouristPointSearch } from "./adminTouristPointSearch";

const point = {
  title: "Igreja São Francisco",
  summary: "Azulejos portugueses no Pelourinho",
  neighborhood: "Pelourinho",
  city: "Salvador",
};

describe("matchesAdminTouristPointSearch — busca sem acento/multi-termo (onda 335B)", () => {
  it("acha por termos fora de ordem e sem acento", () => {
    expect(matchesAdminTouristPointSearch(point, "francisco sao")).toBe(true);
    expect(matchesAdminTouristPointSearch(point, "sao francisco")).toBe(true);
  });

  it("acha por termo entre título, resumo e bairro", () => {
    expect(matchesAdminTouristPointSearch(point, "pelourinho azulejos")).toBe(true);
    expect(matchesAdminTouristPointSearch(point, "salvador igreja")).toBe(true);
  });

  it("não casa termo ausente", () => {
    expect(matchesAdminTouristPointSearch(point, "farol barra")).toBe(false);
  });

  it("termo impesquisável falha fechado", () => {
    expect(matchesAdminTouristPointSearch(point, "%%%")).toBe(false);
    expect(matchesAdminTouristPointSearch(point, "___")).toBe(false);
  });

  it("sem termo casa tudo, inclusive campos ausentes", () => {
    expect(matchesAdminTouristPointSearch(point, "")).toBe(true);
    expect(matchesAdminTouristPointSearch({}, "  ")).toBe(true);
    expect(matchesAdminTouristPointSearch({}, "igreja")).toBe(false);
  });
});
