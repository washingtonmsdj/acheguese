import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { matchesBusinessLandingSearch } from "./businessSearch";

const farmacia = {
  name: "Farmácia São Cristóvão",
  category: "Saúde",
  description: "Remédios e perfumaria",
};
const salao = {
  name: "Salão Beleza Pura",
  category: "beleza",
  description: "Cortes e escova",
};

describe("matchesBusinessLandingSearch (onda 323B)", () => {
  it("acha nome acentuado a partir de consulta sem acento, e vice-versa", () => {
    expect(matchesBusinessLandingSearch(farmacia, "farmacia")).toBe(true);
    expect(matchesBusinessLandingSearch(farmacia, "sao cristovao")).toBe(true);
    expect(
      matchesBusinessLandingSearch(
        { ...farmacia, name: "Farmacia Popular" },
        "farmácia",
      ),
    ).toBe(true);
  });

  it("multi-termo fora de ordem casa entre nome, categoria e descrição", () => {
    expect(matchesBusinessLandingSearch(salao, "beleza salao")).toBe(true);
    expect(matchesBusinessLandingSearch(salao, "escova salão")).toBe(true);
    expect(matchesBusinessLandingSearch(farmacia, "saude remedios")).toBe(true);
  });

  it("todos os termos precisam casar; termo sem match é vazio honesto", () => {
    expect(matchesBusinessLandingSearch(farmacia, "farmacia centro")).toBe(false);
    expect(matchesBusinessLandingSearch(salao, "pizzaria")).toBe(false);
  });

  it("impesquisável nunca lista tudo; consulta vazia não filtra", () => {
    expect(matchesBusinessLandingSearch(farmacia, "%%%")).toBe(false);
    expect(matchesBusinessLandingSearch(farmacia, "  ")).toBe(true);
    expect(matchesBusinessLandingSearch(farmacia, "")).toBe(true);
  });

  it("landing usa o helper, sem includes cru sensível a acento", () => {
    const page = readFileSync(
      resolve(process.cwd(), "src/app/pages/EmpresasLandingPage.tsx"),
      "utf8",
    );
    expect(page).toContain("matchesBusinessLandingSearch(business, searchQuery)");
    expect(page).not.toContain("value.toLowerCase().includes(query)");
  });
});
