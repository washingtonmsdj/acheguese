import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type {
  MenuCategory,
  MenuItemWithRelations,
  MenuWithCategories,
} from "../types";
import { useGastronomyDetailMenu } from "../pages/useGastronomyDetailMenu";
import {
  menuCategorySectionId,
  pickScrollspyActiveId,
} from "../pages/scrollspy";

function item(
  id: string,
  name: string,
  basePrice: number,
  displayOrder = 0,
): MenuItemWithRelations {
  return {
    id,
    name,
    description: null,
    base_price: basePrice,
    display_order: displayOrder,
    metadata: null,
  } as unknown as MenuItemWithRelations;
}

function category(
  id: string,
  name: string,
  items: MenuItemWithRelations[],
  displayOrder = 0,
): MenuCategory {
  return {
    id,
    menu_id: "menu-1",
    name,
    description: null,
    display_order: displayOrder,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    items,
  } as unknown as MenuCategory;
}

const menu = {
  id: "menu-1",
  categories: [
    category(
      "pizzas",
      "Pizzas",
      [item("p1", "Pizza de calabresa", 32), item("p2", "Pizza de queijo", 28, 1)],
      0,
    ),
    category("bebidas", "Bebidas", [item("b1", "Suco de laranja", 9)], 1),
    category("vazia", "Sobremesas", [], 2),
  ],
} as unknown as MenuWithCategories;

describe("pickScrollspyActiveId (regra pura do scrollspy)", () => {
  const sections = [
    { id: "pizzas", top: -120 },
    { id: "bebidas", top: 240 },
    { id: "sobremesas", top: 900 },
  ];

  it("sem seções devolve null", () => {
    expect(pickScrollspyActiveId([], 168)).toBeNull();
  });

  it("nenhuma seção passou da linha: ativa é a primeira", () => {
    expect(
      pickScrollspyActiveId(
        [
          { id: "pizzas", top: 300 },
          { id: "bebidas", top: 800 },
        ],
        168,
      ),
    ).toBe("pizzas");
  });

  it("ativa é a última cujo topo já passou da linha", () => {
    expect(pickScrollspyActiveId(sections, 168)).toBe("pizzas");
    expect(
      pickScrollspyActiveId(
        [
          { id: "pizzas", top: -400 },
          { id: "bebidas", top: 100 },
          { id: "sobremesas", top: 900 },
        ],
        168,
      ),
    ).toBe("bebidas");
  });

  it("id da seção é estável", () => {
    expect(menuCategorySectionId("pizzas")).toBe("menu-category-pizzas");
  });
});

describe("useGastronomyDetailMenu — seções do scrollspy", () => {
  it("agrupa por categoria com item e ignora categoria vazia", () => {
    const { result } = renderHook(() => useGastronomyDetailMenu(menu));

    expect(result.current.menuSections.map((s) => s.category.id)).toEqual([
      "pizzas",
      "bebidas",
    ]);
    expect(result.current.totalFilteredCount).toBe(3);
  });

  it("busca filtra em todas as seções, não só na categoria ativa", () => {
    const { result } = renderHook(() => useGastronomyDetailMenu(menu));

    act(() => result.current.setQuery("suco"));

    const pizzas = result.current.menuSections.find(
      (s) => s.category.id === "pizzas",
    );
    const bebidas = result.current.menuSections.find(
      (s) => s.category.id === "bebidas",
    );
    expect(pizzas?.items).toHaveLength(0);
    expect(bebidas?.items.map((i) => i.id)).toEqual(["b1"]);
    expect(result.current.totalFilteredCount).toBe(1);
  });

  it("trocar de categoria (scrollspy) não apaga a busca do usuário", () => {
    const { result } = renderHook(() => useGastronomyDetailMenu(menu));

    act(() => result.current.setQuery("pizza"));
    act(() => result.current.setActiveCategory("bebidas"));

    expect(result.current.query).toBe("pizza");
    expect(result.current.activeCategory).toBe("bebidas");
  });
});

describe("travas de fonte — scrollspy e 44px", () => {
  const read = (path: string) =>
    readFileSync(resolve(process.cwd(), path), "utf8");

  it("seção do cardápio renderiza seções empilhadas com scrollspy", () => {
    const source = read(
      "src/modules/business/gastronomy/pages/GastronomyDetailMenuSection.tsx",
    );
    expect(source).toContain("data-menu-section");
    expect(source).toContain("pickScrollspyActiveId");
    expect(source).toContain("menuSections");
    expect(source).toContain("h-11 w-11");
    expect(source).toContain("min-h-[44px]");
  });

  it("detalhe rola até a seção ao tocar no chip", () => {
    const source = read(
      "src/modules/business/gastronomy/pages/GastronomyDetailPage.tsx",
    );
    expect(source).toContain("handleSelectCategory");
    expect(source).toContain("menuCategorySectionId");
    expect(source).toContain("onSelect={handleSelectCategory}");
  });

  it("chips de filtro da landing têm 44px e aria-pressed", () => {
    const source = read(
      "src/modules/business/gastronomy/pages/landing/components/FilterControls.tsx",
    );
    expect(source).not.toContain("h-8");
    expect(source).toContain("min-h-[44px]");
    expect(source).toContain("h-11");
    expect(source).toContain("aria-pressed={isActive}");
    expect(source).toContain("aria-pressed={isOpenNow}");
  });

  it("chips de cozinha da landing têm 44px e aria-pressed", () => {
    const source = read(
      "src/modules/business/gastronomy/pages/GastronomyLandingPage.tsx",
    );
    expect(source).toContain("aria-pressed={isActive}");
    expect(source).toContain("min-h-[44px]");
    expect(source).toContain("justify-start sm:justify-center");
  });
});
