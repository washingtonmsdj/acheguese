import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { matchesFavoriteSearch } from "./favoriteSearch";

const acai = {
  business_name: "Açaí da Praça",
  cuisine_type: "Açaí e sorvetes",
  business_description: "Tigelas no Centro Histórico",
  tags: ["vegano", "entrega rápida"],
};
const pizzaria = {
  business_name: "Pizzaria São Jorge",
  cuisine_type: "Pizzas",
  business_description: "Forno a lenha",
  tags: null,
};

describe("matchesFavoriteSearch (onda 331B)", () => {
  it("acha favorito acentuado a partir de consulta sem acento, e vice-versa", () => {
    expect(matchesFavoriteSearch(acai, "acai praca")).toBe(true);
    expect(matchesFavoriteSearch(pizzaria, "sao jorge")).toBe(true);
    expect(matchesFavoriteSearch({ ...acai, business_name: "Acai da Praca" }, "açaí")).toBe(true);
  });

  it("multi-termo fora de ordem casa entre nome, cozinha, descrição e tags", () => {
    expect(matchesFavoriteSearch(acai, "historico acai")).toBe(true);
    expect(matchesFavoriteSearch(acai, "vegano sorvetes")).toBe(true);
    expect(matchesFavoriteSearch(acai, "rapida tigelas")).toBe(true);
  });

  it("todos os termos precisam casar; termo sem match é vazio honesto", () => {
    expect(matchesFavoriteSearch(acai, "acai pizza")).toBe(false);
    expect(matchesFavoriteSearch(pizzaria, "sushi")).toBe(false);
  });

  it("impesquisável nunca lista tudo; consulta vazia não filtra", () => {
    expect(matchesFavoriteSearch(acai, "%%%")).toBe(false);
    expect(matchesFavoriteSearch(acai, "   ")).toBe(true);
    expect(matchesFavoriteSearch(pizzaria, "pizzas")).toBe(true);
  });

  it("página usa o helper SSOT, sem substring crua sensível a acento", () => {
    const page = readFileSync(
      resolve(__dirname, "MyFavoritesPage.tsx"),
      "utf8",
    );
    expect(page).toContain("matchesFavoriteSearch");
    expect(page).not.toContain("business_name.toLowerCase().includes");
  });
});
