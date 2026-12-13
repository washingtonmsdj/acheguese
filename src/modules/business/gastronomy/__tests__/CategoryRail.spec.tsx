import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CategoryNav } from "../pages/GastronomyDetailNavigation";
import type { MenuCategory } from "../types";

function category(id: string, name: string): MenuCategory {
  return {
    id,
    menu_id: "menu-1",
    name,
    description: null,
    display_order: 0,
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    items: [],
  } as MenuCategory;
}

const categories = [
  category("all", "Todas"),
  category("pizzas", "Pizzas"),
  category("bebidas", "Bebidas"),
  category("sobremesas", "Sobremesas"),
];

describe("CategoryNav (trilho de categorias do detalhe)", () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("esconde categoria sem item e mostra as demais com contagem", () => {
    render(
      <CategoryNav
        categories={categories}
        activeCategory="all"
        onSelect={() => {}}
        itemCounts={{ all: 5, pizzas: 3, bebidas: 2, sobremesas: 0 }}
      />,
    );

    expect(screen.getByRole("button", { name: /Todas/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Pizzas/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Bebidas/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sobremesas/ })).toBeNull();
  });

  it("não renderiza trilho quando nenhuma categoria tem item", () => {
    const { container } = render(
      <CategoryNav
        categories={categories}
        activeCategory="all"
        onSelect={() => {}}
        itemCounts={{ all: 0, pizzas: 0, bebidas: 0, sobremesas: 0 }}
      />,
    );

    expect(container.firstChild).toBeNull();
  });

  it("rola o trilho até o chip ativo ao trocar a categoria", () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;

    const { rerender } = render(
      <CategoryNav
        categories={categories}
        activeCategory="all"
        onSelect={() => {}}
        itemCounts={{ all: 5, pizzas: 3, bebidas: 2 }}
      />,
    );
    scrollIntoView.mockClear();

    rerender(
      <CategoryNav
        categories={categories}
        activeCategory="bebidas"
        onSelect={() => {}}
        itemCounts={{ all: 5, pizzas: 3, bebidas: 2 }}
      />,
    );

    expect(scrollIntoView).toHaveBeenCalled();
    const options = scrollIntoView.mock.calls[0][0] as ScrollIntoViewOptions;
    expect(options.block).toBe("nearest");
    expect(options.inline).toBe("center");
  });

  it("chip tem alvo de toque de 44px", () => {
    render(
      <CategoryNav
        categories={categories}
        activeCategory="all"
        onSelect={() => {}}
        itemCounts={{ all: 5, pizzas: 3 }}
      />,
    );

    expect(screen.getByRole("button", { name: /Pizzas/ }).className).toContain(
      "min-h-[44px]",
    );
  });
});

describe("trilho de categorias da página premium (trava de fonte)", () => {
  const source = readFileSync(
    resolve(
      process.cwd(),
      "src/modules/business/gastronomy/pages/GastronomyPremiumDetailPage.tsx",
    ),
    "utf8",
  );

  it("trilho usa só categorias com item (railCategories)", () => {
    expect(source).toContain("railCategories");
    expect(source).toContain("railCategories.map(");
    expect(source).not.toContain("sortedCategories.map((category)");
  });

  it("seleção inicial cai na primeira categoria com item", () => {
    expect(source).toContain("setActiveCategory(railCategories[0].id)");
  });

  it("chip ativo rola para view e tem 44px", () => {
    expect(source).toContain("categoryButtonRefs");
    expect(source).toContain("scrollIntoView");
    expect(source).toContain("min-h-[44px]");
  });
});
