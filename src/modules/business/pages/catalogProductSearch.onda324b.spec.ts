import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { matchesCatalogProductSearch } from "./catalogProductSearch";

const acai = {
  name: "Açaí 500ml",
  description: "Com granola e leite ninho",
  category: "Sobremesas",
};
const bolo = {
  name: "Bolo de cenoura",
  description: "Cobertura de chocolate",
  category: "Doces",
};

describe("matchesCatalogProductSearch (onda 324B)", () => {
  it("acha nome acentuado a partir de consulta sem acento, e vice-versa", () => {
    expect(matchesCatalogProductSearch(acai, "acai")).toBe(true);
    expect(matchesCatalogProductSearch(acai, "sobremesas")).toBe(true);
    expect(
      matchesCatalogProductSearch({ ...acai, name: "Acai 500ml" }, "açaí"),
    ).toBe(true);
  });

  it("multi-termo fora de ordem casa entre nome, descrição e categoria", () => {
    expect(matchesCatalogProductSearch(acai, "500ml acai")).toBe(true);
    expect(matchesCatalogProductSearch(acai, "granola sobremesas")).toBe(true);
    expect(matchesCatalogProductSearch(bolo, "chocolate cenoura")).toBe(true);
  });

  it("todos os termos precisam casar; termo sem match é vazio honesto", () => {
    expect(matchesCatalogProductSearch(acai, "acai morango")).toBe(false);
    expect(matchesCatalogProductSearch(bolo, "pizza")).toBe(false);
  });

  it("impesquisável nunca lista tudo; consulta vazia não filtra", () => {
    expect(matchesCatalogProductSearch(acai, "%%%")).toBe(false);
    expect(matchesCatalogProductSearch(acai, "  ")).toBe(true);
    expect(matchesCatalogProductSearch(acai, "")).toBe(true);
  });

  it("página usa o helper, sem includes cru sensível a acento", () => {
    const page = readFileSync(
      resolve(
        process.cwd(),
        "src/modules/business/pages/EmpresaCatalogoPublicoPage.tsx",
      ),
      "utf8",
    );
    expect(page).toContain("matchesCatalogProductSearch(p, search)");
    expect(page).not.toContain("p.name.toLowerCase().includes(q)");
  });
});
