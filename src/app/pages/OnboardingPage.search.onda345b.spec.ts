import { describe, expect, it } from "vitest";
import {
  filterNeighborhoodsBySearch,
  matchesNeighborhoodSearch,
} from "./OnboardingPage.search";

const neighborhoods = ["São Cristóvão", "Pituba", "Barra", "Itapuã"];

describe("OnboardingPage.search (onda 345B)", () => {
  it("acha sem acento e com multi-termo AND em qualquer ordem", () => {
    expect(matchesNeighborhoodSearch("São Cristóvão", "sao cristovao")).toBe(true);
    expect(matchesNeighborhoodSearch("São Cristóvão", "cristovao sao")).toBe(true);
    expect(matchesNeighborhoodSearch("São Cristóvão", "  CRISTOVAO   sao ")).toBe(true);
    expect(filterNeighborhoodsBySearch(neighborhoods, "itapua")).toEqual(["Itapuã"]);
  });

  it("também casa quando a consulta traz o acento", () => {
    expect(filterNeighborhoodsBySearch(neighborhoods, "são cristóvão")).toEqual([
      "São Cristóvão",
    ]);
  });

  it("consulta vazia/só espaços não filtra", () => {
    expect(filterNeighborhoodsBySearch(neighborhoods, "")).toEqual(neighborhoods);
    expect(filterNeighborhoodsBySearch(neighborhoods, "   ")).toEqual(neighborhoods);
  });

  it("termo impesquisável falha fechado, nunca lista tudo", () => {
    expect(filterNeighborhoodsBySearch(neighborhoods, "%%%")).toEqual([]);
    expect(filterNeighborhoodsBySearch(neighborhoods, "___")).toEqual([]);
    expect(filterNeighborhoodsBySearch(neighborhoods, "%%% pituba")).toEqual([]);
  });

  it("termo ausente não casa (AND, não OR)", () => {
    expect(filterNeighborhoodsBySearch(neighborhoods, "pituba barra")).toEqual([]);
    expect(filterNeighborhoodsBySearch(neighborhoods, "pituba")).toEqual(["Pituba"]);
  });
});
