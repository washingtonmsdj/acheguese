import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  MENU_SCROLLSPY_ACTIVATION_OFFSET,
  menuCategorySectionId,
  pickScrollspyActiveId,
} from "../pages/scrollspy";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const PREMIUM_PAGE =
  "src/modules/business/gastronomy/pages/GastronomyPremiumDetailPage.tsx";
const FILTERS_PANEL =
  "src/modules/business/gastronomy/pages/landing/components/AdvancedFiltersPanel.tsx";

describe("scrollspy premium — regra pura aplicada às seções empilhadas", () => {
  it("categoria ativa acompanha a rolagem entre as seções do premium", () => {
    const sections = [
      { id: "pizzas", top: -320 },
      { id: "bebidas", top: 140 },
      { id: "sobremesas", top: 980 },
    ];
    expect(pickScrollspyActiveId(sections, MENU_SCROLLSPY_ACTIVATION_OFFSET)).toBe(
      "bebidas",
    );
    expect(menuCategorySectionId("bebidas")).toBe("menu-category-bebidas");
  });
});

describe("travas de fonte — GastronomyPremiumDetailPage (onda 4)", () => {
  const source = read(PREMIUM_PAGE);

  it("renderiza seções empilhadas por categoria, não a grade de uma categoria só", () => {
    expect(source).toContain("visibleMenuSections.map");
    expect(source).toContain("data-premium-menu-section");
    expect(source).toContain("menuCategorySectionId(section.category.id)");
    expect(source).not.toContain("filteredItems");
    expect(source).not.toContain("activeCategoryData");
  });

  it("scrollspy sincroniza a categoria ativa com a rolagem", () => {
    expect(source).toContain("pickScrollspyActiveId");
    expect(source).toContain("MENU_SCROLLSPY_ACTIVATION_OFFSET");
    expect(source).toContain("requestAnimationFrame");
    expect(source).toContain("addEventListener('scroll'");
  });

  it("tocar no chip rola até a seção (respeitando reduced-motion)", () => {
    expect(source).toContain("handleSelectPremiumCategory");
    expect(source).toContain("onClick={() => handleSelectPremiumCategory(category.id)}");
    expect(source).toContain("prefers-reduced-motion");
  });

  it("alvos de toque do premium têm 44px", () => {
    expect(source).not.toContain("h-8 w-8");
    expect(source).toContain("h-11 w-11");
    // chips de categoria + botões de dieta + ordenação
    expect(source).toContain("min-h-[44px]");
    expect(source).toContain('className="h-11 pl-9"');
  });

  it("filtros de dieta anunciam o estado (aria-pressed)", () => {
    expect(source).toContain("aria-pressed={veganOnly}");
    expect(source).toContain("aria-pressed={vegetarianOnly}");
    expect(source).toContain("aria-pressed={glutenFreeOnly}");
    expect(source).toContain("aria-pressed={lactoseFreeOnly}");
  });

  it("busca/filtros valem para todas as seções (total consolidado)", () => {
    expect(source).toContain("totalFilteredCount");
    expect(source).toContain("filterAndSortItems(category.items ?? [])");
  });
});

describe("travas de fonte — AdvancedFiltersPanel 44px (onda 4)", () => {
  const source = read(FILTERS_PANEL);

  it("gatilho do select de preço tem 44px", () => {
    expect(source).toContain("h-11 min-h-[44px]");
    expect(source).not.toContain('className="bg-secondary/50"');
  });

  it("itens do select têm 44px de altura mínima", () => {
    expect(source).toContain('className="min-h-[44px]"');
  });

  it("rótulo associado ao gatilho (htmlFor/id)", () => {
    expect(source).toContain('htmlFor="advanced-filters-price-range"');
    expect(source).toContain('id="advanced-filters-price-range"');
  });
});
