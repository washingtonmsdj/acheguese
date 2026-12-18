import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  isMenuItemSellable,
  isMenuItemSoldOut,
  resolveMenuItemAvailabilityStatus,
} from "@/core/business/services/menuItemAvailability";
import { GastronomyCartService } from "@/modules/business/gastronomy/cart/GastronomyCartService";
import type { MenuItemWithRelations } from "@/modules/business/gastronomy/types";

/**
 * Onda 277 — SSOT disponibilidade/estoque.
 * Defeito: estoque 0 so era "Esgotado" no admin; cliente (card,
 * drawer, premium, carrinho, pizza) so olhava is_available e
 * deixava adicionar/pedir item sem estoque.
 * Correcao: menuItemAvailability e o unico juiz; estoque 0 (ou nao
 * provado) = esgotado nao vendavel em toda superficie + escrita.
 */

function makeItem(
  overrides: Partial<MenuItemWithRelations> = {},
): MenuItemWithRelations {
  return {
    id: "item-1",
    category_id: "category-1",
    category: { id: "category-1", is_available: true },
    name: "Prato do dia",
    base_price: 25,
    is_vegetarian: false,
    is_vegan: false,
    is_gluten_free: false,
    is_lactose_free: false,
    is_spicy: false,
    is_available: true,
    is_featured: false,
    display_order: 1,
    metadata: {},
    created_at: "2026-12-17T00:00:00.000Z",
    updated_at: "2026-12-17T00:00:00.000Z",
    variants: [],
    addons: [],
    ...overrides,
  };
}

describe("menuItemAvailability (SSOT puro)", () => {
  it("estoque 0 no metadata = esgotado nao vendavel mesmo disponivel", () => {
    const item = { is_available: true, metadata: { stock_quantity: 0 } };
    expect(isMenuItemSoldOut(item)).toBe(true);
    expect(isMenuItemSellable(item)).toBe(false);
    expect(resolveMenuItemAvailabilityStatus(item)).toBe("soldOut");
  });

  it("estoque 0 no shape admin (stock_quantity) = esgotado", () => {
    expect(isMenuItemSellable({ is_available: true, stock_quantity: 0 })).toBe(
      false,
    );
  });

  it("estoque positivo vende; sem controle vende se disponivel", () => {
    expect(
      isMenuItemSellable({ is_available: true, metadata: { stock_quantity: 3 } }),
    ).toBe(true);
    expect(isMenuItemSellable({ is_available: true, metadata: {} })).toBe(true);
    expect(
      isMenuItemSellable({ is_available: true, metadata: { stock_quantity: null } }),
    ).toBe(true);
    expect(isMenuItemSellable({ is_available: true, stock_quantity: null })).toBe(
      true,
    );
  });

  it("pausado nao vende mesmo com estoque; estoque nao provado fail-closed", () => {
    expect(
      resolveMenuItemAvailabilityStatus({
        is_available: false,
        metadata: { stock_quantity: 5 },
      }),
    ).toBe("paused");
    for (const stock of [-1, 1.5, Number.NaN, "0", "abc"]) {
      expect(
        isMenuItemSellable({ is_available: true, metadata: { stock_quantity: stock } }),
      ).toBe(false);
    }
  });
});

describe("GastronomyCartService (portao de adicionar/pedir)", () => {
  it("bloqueia adicionar item esgotado (estoque 0, is_available true)", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeItem({ metadata: { stock_quantity: 0 } }),
      }),
    ).toThrow(/esgotado/i);
  });

  it("permite item com estoque e item sem controle", () => {
    expect(
      GastronomyCartService.buildCartItem({
        item: makeItem({ metadata: { stock_quantity: 2 } }),
      }).item_id,
    ).toBe("item-1");
    expect(
      GastronomyCartService.buildCartItem({ item: makeItem() }).item_id,
    ).toBe("item-1");
  });
});

describe("fiacao das superficies no SSOT (fonte)", () => {
  const read = (path: string) =>
    readFileSync(resolve(process.cwd(), path), "utf8");

  it("cliente: card, drawer, premium e pizza usam o juiz unico", () => {
    expect(
      read("src/modules/business/gastronomy/components/MenuItemCard.tsx"),
    ).toContain("isMenuItemSellable(item)");
    expect(
      read("src/modules/business/gastronomy/components/MenuItemDetailDrawer.tsx"),
    ).toContain("isMenuItemSellable(resolvedItem)");
    expect(
      read("src/modules/business/gastronomy/pages/GastronomyPremiumDetailPage.tsx"),
    ).toContain("isMenuItemSellable(item)");
    expect(
      read(
        "src/modules/business/gastronomy/niches/pizzaria/PizzaCartItemBuilder.ts",
      ),
    ).toContain("isMenuItemSoldOut(selection.item)");
  });

  it("admin + escrita: ItemCard e MenuService nao vendem esgotado", () => {
    const card = read(
      "src/modules/business/gastronomy/components/menu/ItemCard.tsx",
    );
    expect(card).toContain("const isSoldOut = isMenuItemSoldOut(item)");
    expect(card).toContain("disabled={isSoldOut}");
    const service = read("src/core/business/services/MenuService.ts");
    expect(service).toContain("reponha o estoque antes de disponibilizar");
    expect(service).toContain("updates.is_available = false");
  });

  it("catalogo publico nao oferta esgotado", () => {
    const queries = read("src/core/business/services/menu.queries.ts");
    expect(queries).toContain(".filter((item) => !isMenuItemSoldOut(item))");
  });
});
