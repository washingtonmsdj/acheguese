import { describe, expect, it } from "vitest";

import {
  MODULE_SLUGS,
  buildCityTerritoryBaseUrl,
  buildCommunityTerritoryUrl,
  buildModuleTerritoryUrl,
  buildPublicTerritoryBaseUrlFromInput,
  extractCommunityTerritoryBaseUrl,
  hasPublicCityTerritoryPath,
} from "@/core/routing/utils/territoryUrls";

describe("territoryUrls fail-closed (onda 349B)", () => {
  it("UF inventada ou slug não canônico não vira base territorial", () => {
    expect(extractCommunityTerritoryBaseUrl("/xx/salvador/comunidade")).toBeNull();
    expect(extractCommunityTerritoryBaseUrl("/br/salvador/comunidade")).toBeNull();
    expect(extractCommunityTerritoryBaseUrl("/ba/são-paulo/comunidade")).toBeNull();
    expect(extractCommunityTerritoryBaseUrl("/ba/salvador/pituba!/comunidade")).toBeNull();
    expect(extractCommunityTerritoryBaseUrl("/ba/undefined/comunidade")).toBeNull();
    expect(hasPublicCityTerritoryPath("/xx/salvador")).toBe(false);
    expect(hasPublicCityTerritoryPath("/ba/empresas")).toBe(false);
    expect(() => buildCityTerritoryBaseUrl("/xx/salvador")).toThrow();
    expect(() => buildCommunityTerritoryUrl("/xx/salvador")).toThrow();
  });

  it("canonicaliza caixa e preserva território provado", () => {
    expect(extractCommunityTerritoryBaseUrl("/BA/SALVADOR/PITUBA/comunidade")).toBe(
      "/ba/salvador/pituba",
    );
    expect(hasPublicCityTerritoryPath("/BA/Salvador")).toBe(true);
    expect(buildCityTerritoryBaseUrl("/br/BA/SALVADOR/pituba")).toBe("/ba/salvador");
    expect(buildCommunityTerritoryUrl("/BA/SALVADOR")).toBe("/ba/salvador/comunidade");
  });

  it("módulo/sufixo nunca é território e módulo inventado não monta rota", () => {
    expect(extractCommunityTerritoryBaseUrl("/ba/salvador/empresas/comunidade")).toBeNull();
    expect(() => buildCommunityTerritoryUrl("/ba/salvador/comunidade")).toThrow();
    expect(() =>
      buildModuleTerritoryUrl("inventado" as never, "/ba/salvador"),
    ).toThrow();
    expect(() => buildModuleTerritoryUrl(MODULE_SLUGS.business, "/")).toThrow();
    expect(() => buildModuleTerritoryUrl(MODULE_SLUGS.business, "/xx/salvador")).toThrow();
    expect(buildModuleTerritoryUrl(MODULE_SLUGS.business, "/BA/SALVADOR/PITUBA")).toBe(
      "/ba/salvador/pituba/empresas",
    );
  });

  it("entrada com território inválido/sentinela não cai para a cidade em silêncio", () => {
    expect(() =>
      buildPublicTerritoryBaseUrlFromInput("BA", "Salvador", "!!!"),
    ).toThrow();
    expect(() =>
      buildPublicTerritoryBaseUrlFromInput("BA", "undefined"),
    ).toThrow();
    expect(() =>
      buildPublicTerritoryBaseUrlFromInput("BA", "Salvador", "Comunidade"),
    ).toThrow();
    expect(buildPublicTerritoryBaseUrlFromInput("BA", "Salvador", "Pituba")).toBe(
      "/ba/salvador/pituba",
    );
  });
});
