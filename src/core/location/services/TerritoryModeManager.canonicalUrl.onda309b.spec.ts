import { describe, expect, it } from "vitest";

import { TerritoryModeManager } from "./TerritoryModeManager";

const homeDistrict = { path: "/ba/salvador/barra" };
const homeCity = { path: "/ba/salvador" };

function shouldForce(pathname: string): boolean {
  return TerritoryModeManager.shouldForceModeToCityFromUrl(
    pathname,
    homeDistrict,
    homeCity,
  );
}

describe("TerritoryModeManager.shouldForceModeToCityFromUrl (onda 309B)", () => {
  it("não força cidade no próprio bairro em rota canônica com módulo", () => {
    expect(shouldForce("/ba/salvador/barra/empresas")).toBe(false);
    expect(shouldForce("/ba/salvador/barra/mapa")).toBe(false);
    expect(shouldForce("/ba/salvador/barra")).toBe(false);
  });

  it("força cidade em outro bairro da mesma cidade", () => {
    expect(shouldForce("/ba/salvador/pituba/empresas")).toBe(true);
    expect(shouldForce("/ba/salvador/pituba")).toBe(true);
  });

  it("não trata módulo de nível cidade como bairro", () => {
    expect(shouldForce("/ba/salvador/empresas")).toBe(false);
    expect(shouldForce("/ba/salvador/mapa")).toBe(false);
    expect(shouldForce("/ba/salvador")).toBe(false);
  });

  it("não força por bairro homônimo de outra cidade/UF", () => {
    expect(shouldForce("/sp/sao-paulo/barra/empresas")).toBe(false);
    expect(shouldForce("/ba/feira-de-santana/pituba/empresas")).toBe(false);
  });

  it("rejeita URL legada module-first e rotas não territoriais", () => {
    expect(shouldForce("/empresas/ba/salvador/pituba")).toBe(false);
    expect(shouldForce("/perfil/configuracoes")).toBe(false);
    expect(shouldForce("/")).toBe(false);
  });

  it("aceita geographic_path com prefixo /br nas âncoras da casa", () => {
    expect(
      TerritoryModeManager.shouldForceModeToCityFromUrl(
        "/ba/salvador/barra/empresas",
        { geographic_path: "/br/ba/salvador/barra" },
        { geographic_path: "/br/ba/salvador" },
      ),
    ).toBe(false);
    expect(
      TerritoryModeManager.shouldForceModeToCityFromUrl(
        "/ba/salvador/pituba/empresas",
        { geographic_path: "/br/ba/salvador/barra" },
        { geographic_path: "/br/ba/salvador" },
      ),
    ).toBe(true);
  });

  it("nunca força com âncora da casa inválida ou divergente", () => {
    const url = "/ba/salvador/pituba/empresas";
    expect(
      TerritoryModeManager.shouldForceModeToCityFromUrl(url, { path: "" }, homeCity),
    ).toBe(false);
    expect(
      TerritoryModeManager.shouldForceModeToCityFromUrl(url, { path: "/ba/salvador" }, homeCity),
    ).toBe(false);
    expect(
      TerritoryModeManager.shouldForceModeToCityFromUrl(
        url,
        homeDistrict,
        { path: "/ba/feira-de-santana" },
      ),
    ).toBe(false);
    expect(
      TerritoryModeManager.shouldForceModeToCityFromUrl(url, null, homeCity),
    ).toBe(false);
    expect(
      TerritoryModeManager.shouldForceModeToCityFromUrl(url, homeDistrict, null),
    ).toBe(false);
  });

  it("nunca força com segmento territorial inválido na URL", () => {
    expect(shouldForce("/ba/salvador/..%2Fadmin/empresas")).toBe(false);
    expect(shouldForce("/bahia/salvador/pituba/empresas")).toBe(false);
    expect(shouldForce("/ba/salvador/Pituba/empresas")).toBe(false);
  });
});
