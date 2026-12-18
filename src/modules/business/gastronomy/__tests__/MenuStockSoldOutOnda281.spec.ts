import { describe, expect, it } from "vitest";

import {
  cartStockRecheckRejection,
  isMenuItemSellable,
  isMenuItemSoldOut,
} from "@/core/business/services/menuItemAvailability";
import { GastronomyCartService } from "@/modules/business/gastronomy/cart/GastronomyCartService";
import type { MenuItemWithRelations } from "@/modules/business/gastronomy/types";

function makeItem(
  metadata: Record<string, unknown>,
): MenuItemWithRelations {
  return {
    id: "item-1",
    category_id: "category-1",
    category: { id: "category-1", is_available: true },
    name: "Pizza Especial",
    base_price: 32,
    is_vegetarian: false,
    is_vegan: false,
    is_gluten_free: false,
    is_lactose_free: false,
    is_spicy: false,
    is_available: true,
    is_featured: false,
    display_order: 1,
    metadata,
    created_at: "2026-04-08T00:00:00.000Z",
    updated_at: "2026-04-08T00:00:00.000Z",
    variants: [],
    addons: [],
  } as MenuItemWithRelations;
}

describe("onda281 estoque esgotado nao vendavel", () => {
  it("SSOT: estoque 0/invalido esgotado mesmo com is_available; sem controle vendavel", () => {
    expect(isMenuItemSoldOut({ is_available: true, metadata: { stock_quantity: 0 } })).toBe(true);
    expect(isMenuItemSellable({ is_available: true, metadata: { stock_quantity: 0 } })).toBe(false);
    expect(isMenuItemSoldOut({ metadata: { stock_quantity: -1 } })).toBe(true);
    expect(isMenuItemSoldOut({ metadata: { stock_quantity: "0" } })).toBe(true);
    expect(isMenuItemSoldOut({ stock_quantity: 0 })).toBe(true);
    expect(isMenuItemSellable({ is_available: true, metadata: {} })).toBe(true);
    expect(isMenuItemSellable({ is_available: true, metadata: { stock_quantity: null } })).toBe(true);
    expect(isMenuItemSellable({ is_available: true, metadata: { stock_quantity: 3 } })).toBe(true);
  });

  it("carrinho: item esgotado nao adiciona, com mensagem honesta", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({ item: makeItem({ stock_quantity: 0 }) }),
    ).toThrow(/está esgotado e não pode ser pedido/);
  });

  it("carrinho: quantidade acima do estoque controlado nao adiciona", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeItem({ stock_quantity: 2 }),
        quantity: 3,
      }),
    ).toThrow(/Estoque insuficiente.*restam 2/);
    expect(
      GastronomyCartService.buildCartItem({
        item: makeItem({ stock_quantity: 2 }),
        quantity: 2,
      }).quantity,
    ).toBe(2);
    expect(
      GastronomyCartService.buildCartItem({ item: makeItem({}), quantity: 99 })
        .quantity,
    ).toBe(99);
  });

  it("checkout recheck: esgotou depois do carrinho reprova (agregado por item)", () => {
    const lines = [
      { item_id: "item-1", name: "Pizza Especial", quantity: 2 },
      { item_id: "item-1", name: "Pizza Especial", quantity: 2 },
    ];
    expect(
      cartStockRecheckRejection(
        lines,
        new Map([["item-1", { is_available: true, metadata: { stock_quantity: 0 } }]]),
      ),
    ).toMatch(/está esgotado/);
    expect(
      cartStockRecheckRejection(
        lines,
        new Map([["item-1", { is_available: true, metadata: { stock_quantity: 3 } }]]),
      ),
    ).toMatch(/Estoque insuficiente.*restam 3/);
    expect(
      cartStockRecheckRejection(
        lines,
        new Map([["item-1", { is_available: true, metadata: { stock_quantity: 4 } }]]),
      ),
    ).toBeNull();
  });

  it("checkout recheck fail-closed: item ausente/pausado na releitura reprova", () => {
    const lines = [{ item_id: "item-1", name: "Pizza Especial", quantity: 1 }];
    expect(cartStockRecheckRejection(lines, new Map([["item-1", null]]))).toMatch(
      /não está mais disponível/,
    );
    expect(cartStockRecheckRejection(lines, new Map())).toMatch(
      /não está mais disponível/,
    );
    expect(
      cartStockRecheckRejection(
        lines,
        new Map([["item-1", { is_available: false, metadata: {} }]]),
      ),
    ).toMatch(/não está mais disponível/);
  });
});
