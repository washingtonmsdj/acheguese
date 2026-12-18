import { describe, expect, it } from "vitest";

import {
  canonicalFoodCategory,
  filterFood,
  FOOD_CATEGORIES,
  FOOD_KINDS,
  FOOD_PLACES,
  foodCategoriesOf,
  knownFoodCategory,
  type FoodPlace,
} from "@/app/pages/nordeste/foodCatalog";

const semAcentoMinuscula = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const place = (id: number, category: string): FoodPlace => ({
  ...FOOD_PLACES[0],
  id,
  name: `Lugar ${id}`,
  category,
  haystack: "",
});

const noFilters = {
  q: "",
  kind: "",
  hood: "",
  onlyWhats: false,
  onlyInsta: false,
  onlyOpen: false,
  sort: "az" as const,
  origin: null,
};

describe("identidade da categoria de gastronomia segue o foodKind (SSOT)", () => {
  it("variante sem acento/caixa resolve para a categoria canônica; desconhecida é Outros", () => {
    for (const category of Object.keys(FOOD_KINDS)) {
      expect(canonicalFoodCategory(category), category).toBe(category);
      expect(canonicalFoodCategory(semAcentoMinuscula(category)), category).toBe(category);
      expect(canonicalFoodCategory(`  ${category.toUpperCase()}  `), category).toBe(category);
      expect(knownFoodCategory(semAcentoMinuscula(category)), category).toBe(category);
    }
    expect(canonicalFoodCategory("categoria que nao existe")).toBe("Outros");
    expect(canonicalFoodCategory("")).toBe("Outros");
    // Filtro digitado na URL não é dado de lugar: desconhecido não vira Outros.
    expect(knownFoodCategory("categoria que nao existe")).toBeNull();
    expect(knownFoodCategory("")).toBeNull();
  });

  it("contagem dos chips agrega variantes na mesma categoria, sem duplicar chip", () => {
    const categories = foodCategoriesOf([
      place(1, "Pizzaria"),
      place(2, "pizzaria"),
      place(3, "  PIZZARIA "),
      place(4, "cafe e padaria"),
      place(5, "Café e padaria"),
      place(6, "categoria que nao existe"),
      place(7, "Outros"),
    ]);
    expect(categories).toEqual([
      { category: "Pizzaria", count: 3 },
      { category: "Café e padaria", count: 2 },
      { category: "Outros", count: 2 },
    ]);
  });

  it("filtro por tipo casa variante do lugar e variante do parâmetro", () => {
    const places = [
      place(1, "Café e padaria"),
      place(2, "cafe e padaria"),
      place(3, "Pizzaria"),
      place(4, "categoria que nao existe"),
    ];
    const ids = (kind: string) =>
      filterFood(places, { ...noFilters, kind }).map((p) => p.id);
    expect(ids("Café e padaria")).toEqual([1, 2]);
    expect(ids("cafe e padaria")).toEqual([1, 2]);
    expect(ids("  CAFÉ E PADARIA ")).toEqual([1, 2]);
    // Lugar fora da taxonomia aparece no chip Outros, como ícone/capa/cuisine já diziam.
    expect(ids("Outros")).toEqual([4]);
    expect(ids("outros")).toEqual([4]);
    // Tipo desconhecido na URL não é reinterpretado como Outros.
    expect(ids("categoria que nao existe")).toEqual([]);
    expect(ids("")).toEqual([1, 2, 3, 4]);
  });

  it("catálogo real: chips só têm categorias canônicas e somam todos os lugares", () => {
    const known = new Set(Object.keys(FOOD_KINDS));
    for (const { category } of FOOD_CATEGORIES) expect(known.has(category), category).toBe(true);
    expect(FOOD_CATEGORIES.reduce((sum, { count }) => sum + count, 0)).toBe(FOOD_PLACES.length);
    expect(new Set(FOOD_CATEGORIES.map(({ category }) => category)).size).toBe(FOOD_CATEGORIES.length);
  });
});
