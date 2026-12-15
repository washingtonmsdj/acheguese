import { describe, expect, it } from "vitest";

import {
  getTerritoryHeroImage,
  TERRITORY_HERO_ASSETS,
} from "../territoryHeroAssets";

describe("getTerritoryHeroImage", () => {
  it("slug sem arquivo no manifesto retorna null (fallback, nunca 404)", () => {
    expect(getTerritoryHeroImage("bairro-sem-hero")).toBeNull();
    expect(getTerritoryHeroImage("")).toBeNull();
    expect(getTerritoryHeroImage(null)).toBeNull();
    expect(getTerritoryHeroImage(undefined)).toBeNull();
  });

  it("srcSet declara as larguras reais, nao 768/1280 genericos", () => {
    expect(getTerritoryHeroImage("salvador")).toEqual({
      src: "/territory/heroes/salvador.jpg",
      srcSet:
        "/territory/heroes/salvador-768.webp 768w, /territory/heroes/salvador.jpg 1280w",
    });
    expect(getTerritoryHeroImage("santa-cruz")?.srcSet).toBe(
      "/territory/heroes/santa-cruz-768.webp 768w, /territory/heroes/santa-cruz.jpg 800w",
    );
  });

  it("original de 640px usa candidato unico webp, sem descritor duplicado", () => {
    expect(getTerritoryHeroImage("barra")).toEqual({
      src: "/territory/heroes/barra-768.webp",
      srcSet: "/territory/heroes/barra-768.webp 640w",
    });
  });

  it("manifesto tem os 11 heroes auditados", () => {
    expect(Object.keys(TERRITORY_HERO_ASSETS).sort()).toEqual([
      "barra",
      "chapada-do-rio-vermelho",
      "complexo-do-nordeste-de-amaralina",
      "nordeste-de-amaralina",
      "ondina",
      "pituba",
      "rio-vermelho",
      "salvador",
      "santa-cruz",
      "stiep",
      "vale-das-pedrinhas",
    ]);
  });
});
