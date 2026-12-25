import { describe, expect, it } from "vitest";

import { GastronomyCartService } from "@/modules/business/gastronomy/cart/GastronomyCartService";
import type { MenuItemWithRelations } from "@/modules/business/gastronomy/types";

const ts = "2026-04-08T00:00:00.000Z";

function makeMenuItem(
  overrides: Partial<MenuItemWithRelations> = {},
): MenuItemWithRelations {
  return {
    id: "item-1",
    category_id: "category-1",
    name: "Pizza Especial",
    description: "Molho da casa",
    base_price: 32,
    image_url: "https://cdn.example.test/pizza-especial.jpg",
    is_vegetarian: false,
    is_vegan: false,
    is_gluten_free: false,
    is_lactose_free: false,
    is_spicy: false,
    is_available: true,
    is_featured: false,
    display_order: 1,
    metadata: {},
    created_at: ts,
    updated_at: ts,
    category: {
      id: "category-1",
      business_id: "business-1",
      name: "Pizzas",
      description: null,
      image_url: null,
      is_available: true,
      display_order: 1,
      created_at: ts,
      updated_at: ts,
    },
    variants: [
      {
        id: "variant-large",
        item_id: "item-1",
        name: "Grande",
        price_adjustment: 8,
        is_default: true,
        is_available: true,
        display_order: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: "variant-small",
        item_id: "item-1",
        name: "Pequena",
        price_adjustment: 0,
        is_default: false,
        is_available: true,
        display_order: 2,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: "variant-family",
        item_id: "item-1",
        name: "Família",
        price_adjustment: 16,
        is_default: false,
        is_available: false,
        display_order: 3,
        created_at: ts,
        updated_at: ts,
      },
    ],
    addons: [
      {
        id: "addon-cheese",
        item_id: "item-1",
        name: "Extra queijo",
        price: 5,
        max_quantity: 3,
        is_available: true,
        display_order: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: "addon-bacon",
        item_id: "item-1",
        name: "Bacon",
        price: 7,
        max_quantity: 2,
        is_available: false,
        display_order: 2,
        created_at: ts,
        updated_at: ts,
      },
    ],
    ...overrides,
  };
}

describe("GastronomyCartService seleção explícita fail-closed (onda 307A)", () => {
  it("variant_id inexistente reprova, não cai para a default", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeMenuItem(),
        variant_id: "variant-que-nao-existe",
      }),
    ).toThrow(/variação selecionada/i);
  });

  it("variant_id indisponível reprova, não troca nome/preço pela default", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeMenuItem(),
        variant_id: "variant-family",
      }),
    ).toThrow(/variação selecionada/i);
  });

  it("variant_id explícito em item sem variantes disponíveis reprova", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeMenuItem({ variants: [] }),
        variant_id: "variant-large",
      }),
    ).toThrow(/variação selecionada/i);
  });

  it("sem seleção, default legítimo é preservado (undefined e null)", () => {
    for (const variant_id of [undefined, null]) {
      const cartItem = GastronomyCartService.buildCartItem({
        item: makeMenuItem(),
        variant_id,
      });
      expect(cartItem.variant?.variant_id).toBe("variant-large");
      expect(cartItem.subtotal).toBe(40);
    }
  });

  it("adicional desconhecido selecionado reprova, não é ignorado", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeMenuItem(),
        addon_quantities: { "addon-que-nao-existe": 1 },
      }),
    ).toThrow(/adicional selecionado/i);
  });

  it("adicional indisponível selecionado reprova, não é ignorado", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeMenuItem(),
        addon_quantities: { "addon-cheese": 1, "addon-bacon": 2 },
      }),
    ).toThrow(/adicional selecionado/i);
  });

  it("adicional sem seleção (quantidade 0) não reprova nem entra", () => {
    const cartItem = GastronomyCartService.buildCartItem({
      item: makeMenuItem(),
      addon_quantities: { "addon-bacon": 0, "addon-que-nao-existe": 0 },
    });
    expect(cartItem.addons).toEqual([]);
    expect(cartItem.subtotal).toBe(40);
  });

  it("seleção explícita válida entra exata (variante não-default + adicional)", () => {
    const cartItem = GastronomyCartService.buildCartItem({
      item: makeMenuItem(),
      quantity: 2,
      variant_id: "variant-small",
      addon_quantities: { "addon-cheese": 2 },
    });
    expect(cartItem.variant?.variant_id).toBe("variant-small");
    expect(cartItem.addons).toEqual([
      { addon_id: "addon-cheese", name: "Extra queijo", price: 5, quantity: 2 },
    ]);
    expect(cartItem.subtotal).toBe(74);
  });
});
