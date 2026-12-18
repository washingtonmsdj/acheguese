import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type {
  MenuCategory,
  MenuItemWithRelations,
  MenuWithCategories,
} from "../types";
import { useGastronomyDetailMenu } from "../pages/useGastronomyDetailMenu";
import {
  matchesMenuSearch,
  normalizeMenuSearchText,
} from "../utils/menuSearch";

describe("menuSearch — normalização única da busca do cardápio", () => {
  it("dobra acento, caixa e espaços repetidos", () => {
    expect(normalizeMenuSearchText("  Açaí   com  Granola ")).toBe(
      "acai com granola",
    );
    expect(normalizeMenuSearchText(null)).toBe("");
    expect(normalizeMenuSearchText(undefined)).toBe("");
  });

  it("busca sem acento encontra item acentuado e vice-versa", () => {
    expect(matchesMenuSearch(["Açaí 500ml"], "acai")).toBe(true);
    expect(matchesMenuSearch(["Acai 500ml"], "açaí")).toBe(true);
    expect(matchesMenuSearch(["Moqueca de peixe"], "moqueca")).toBe(true);
  });

  it("espaço duplo e ordem dos termos não escondem o item", () => {
    expect(
      matchesMenuSearch(["Pizza de calabresa"], "pizza  calabresa"),
    ).toBe(true);
    expect(matchesMenuSearch(["Pizza de calabresa"], "calabresa pizza")).toBe(
      true,
    );
    expect(
      matchesMenuSearch(["Pizza", "molho de tomate"], "pizza tomate"),
    ).toBe(true);
  });

  it("termo ausente não casa; busca vazia casa tudo", () => {
    expect(matchesMenuSearch(["Pizza de calabresa"], "pizza frango")).toBe(
      false,
    );
    expect(matchesMenuSearch(["Pizza de calabresa"], "   ")).toBe(true);
    expect(matchesMenuSearch(["Pizza de calabresa"], "")).toBe(true);
  });
});

function item(
  id: string,
  name: string,
  description: string | null = null,
): MenuItemWithRelations {
  return {
    id,
    name,
    description,
    base_price: 30,
    display_order: 0,
    metadata: null,
  } as unknown as MenuItemWithRelations;
}

const menu = {
  id: "menu-1",
  categories: [
    {
      id: "pratos",
      menu_id: "menu-1",
      name: "Pratos",
      description: null,
      display_order: 0,
      is_available: true,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      items: [
        item("i1", "Açaí com granola"),
        item("i2", "Pizza de calabresa", "Molho de tomate e orégano"),
      ],
    } as unknown as MenuCategory,
  ],
} as unknown as MenuWithCategories;

describe("useGastronomyDetailMenu — busca do cliente", () => {
  it("'acai' encontra 'Açaí com granola' nas seções", () => {
    const { result } = renderHook(() => useGastronomyDetailMenu(menu));

    act(() => result.current.setQuery("acai"));

    expect(result.current.totalFilteredCount).toBe(1);
    expect(result.current.menuSections[0]?.items.map((i) => i.id)).toEqual([
      "i1",
    ]);
  });

  it("espaço duplo e termo da descrição encontram a pizza", () => {
    const { result } = renderHook(() => useGastronomyDetailMenu(menu));

    act(() => result.current.setQuery("pizza  oregano"));

    expect(result.current.menuSections[0]?.items.map((i) => i.id)).toEqual([
      "i2",
    ]);
  });
});
