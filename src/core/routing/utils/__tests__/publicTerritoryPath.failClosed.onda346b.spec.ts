import { describe, expect, it } from "vitest";
import {
  isCommunityTerritoryStaticSegment,
  parsePublicTerritoryPath,
} from "../publicTerritoryPath";

describe("parsePublicTerritoryPath fail-closed (onda 346B)", () => {
  it("rejeita UF inventada em vez de afirmar território", () => {
    expect(parsePublicTerritoryPath("/xx/salvador/pituba")).toEqual({});
    expect(parsePublicTerritoryPath("/br/salvador")).toEqual({});
    expect(parsePublicTerritoryPath("/zz/sao-paulo/empresas")).toEqual({});
    expect(parsePublicTerritoryPath("/aa/salvador/comunidade/feed")).toEqual(
      {},
    );
  });

  it("aceita UF real do SSOT", () => {
    expect(parsePublicTerritoryPath("/ac/rio-branco")).toEqual({
      state: "ac",
      city: "rio-branco",
      territorySlug: undefined,
    });
    expect(parsePublicTerritoryPath("/df/brasilia/plano-piloto")).toEqual({
      state: "df",
      city: "brasilia",
      territorySlug: "plano-piloto",
    });
    expect(parsePublicTerritoryPath("/sp/sao-paulo")).toEqual({
      state: "sp",
      city: "sao-paulo",
      territorySlug: undefined,
    });
    expect(parsePublicTerritoryPath("/to/palmas")).toEqual({
      state: "to",
      city: "palmas",
      territorySlug: undefined,
    });
  });

  it("canonicaliza caixa: UF/cidade/território minúsculos, módulo não vira território", () => {
    expect(parsePublicTerritoryPath("/BA/SALVADOR/PITUBA")).toEqual({
      state: "ba",
      city: "salvador",
      territorySlug: "pituba",
    });
    expect(parsePublicTerritoryPath("/ba/salvador/EMPRESAS")).toEqual({
      state: "ba",
      city: "salvador",
      territorySlug: undefined,
    });
    expect(parsePublicTerritoryPath("/BA/Salvador/Comunidade")).toEqual({
      state: "ba",
      city: "salvador",
      territorySlug: undefined,
    });
  });

  it("rejeita cidade que não é slug provado", () => {
    expect(parsePublicTerritoryPath("/ba/são-paulo")).toEqual({});
    expect(parsePublicTerritoryPath("/ba/-salvador")).toEqual({});
    expect(parsePublicTerritoryPath("/ba/salvador--x")).toEqual({});
    expect(parsePublicTerritoryPath("/ba/salvador_x")).toEqual({});
    expect(parsePublicTerritoryPath("/ba/salvador%20x")).toEqual({});
    expect(parsePublicTerritoryPath("/ba/..")).toEqual({});
  });

  it("rejeita território que não é slug provado sem afirmar a cidade", () => {
    expect(parsePublicTerritoryPath("/ba/salvador/pituba!")).toEqual({});
    expect(parsePublicTerritoryPath("/ba/salvador/-pituba")).toEqual({});
    expect(parsePublicTerritoryPath("/ba/salvador/pituba?ref=1")).toEqual({});
  });

  it("preserva rotas canônicas válidas", () => {
    expect(
      parsePublicTerritoryPath("/ba/salvador/pituba/comunidade/feed"),
    ).toEqual({ state: "ba", city: "salvador", territorySlug: "pituba" });
    expect(parsePublicTerritoryPath("/ba/salvador/empresas")).toEqual({
      state: "ba",
      city: "salvador",
      territorySlug: undefined,
    });
    expect(parsePublicTerritoryPath("/")).toEqual({});
    expect(parsePublicTerritoryPath("/ba")).toEqual({});
    expect(parsePublicTerritoryPath("")).toEqual({});
  });

  it("isCommunityTerritoryStaticSegment ignora caixa e não inventa estático", () => {
    expect(isCommunityTerritoryStaticSegment("EMPRESAS")).toBe(true);
    expect(isCommunityTerritoryStaticSegment("Feed")).toBe(true);
    expect(isCommunityTerritoryStaticSegment("pituba")).toBe(false);
    expect(isCommunityTerritoryStaticSegment(undefined)).toBe(false);
    expect(isCommunityTerritoryStaticSegment("")).toBe(false);
  });
});
