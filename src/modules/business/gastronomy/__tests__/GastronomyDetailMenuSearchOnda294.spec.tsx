import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type {
  MenuCategory,
  MenuItemWithRelations,
  MenuWithCategories,
} from "../types";
import { useGastronomyDetailMenu } from "../pages/useGastronomyDetailMenu";

function item(
  id: string,
  name: string,
  description: string | null = null,
): MenuItemWithRelations {
  return {
    id,
    name,
    description,
    base_price: 25,
    display_order: 0,
    metadata: null,
    is_available: true,
  } as unknown as MenuItemWithRelations;
}

const menu = {
  id: "menu-1",
  categories: [
    {
      id: "doces",
      menu_id: "menu-1",
      name: "Doces",
      description: null,
      display_order: 0,
      is_active: true,
      is_available: true,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      items: [
        item("a1", "Açaí na tigela", "Com granola e banana"),
        item("p1", "Pizza de calabresa", "Molho de tomate e mussarela"),
        item("s1", "Suco de maracuja", null),
      ],
    } as unknown as MenuCategory,
  ],
} as unknown as MenuWithCategories;

function searchIds(query: string) {
  const { result } = renderHook(() => useGastronomyDetailMenu(menu));
  act(() => result.current.setQuery(query));
  return result.current.menuSections.flatMap((section) =>
    section.items.map((entry) => entry.id),
  );
}

describe("useGastronomyDetailMenu — busca no cardápio (onda 294)", () => {
  it("acha item acentuado a partir de termo sem acento", () => {
    expect(searchIds("acai")).toEqual(["a1"]);
  });

  it("acha item sem acento a partir de termo acentuado", () => {
    expect(searchIds("maracujá")).toEqual(["s1"]);
  });

  it("termos fora de ordem casam nome + descrição", () => {
    expect(searchIds("calabresa pizza")).toEqual(["p1"]);
    expect(searchIds("banana acai")).toEqual(["a1"]);
  });

  it("termo inexistente continua vazio (sem falso positivo)", () => {
    expect(searchIds("sushi")).toEqual([]);
    expect(searchIds("acai sushi")).toEqual([]);
  });
});
