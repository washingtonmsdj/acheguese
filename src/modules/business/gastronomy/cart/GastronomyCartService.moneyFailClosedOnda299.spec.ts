import { describe, expect, it } from "vitest";

import { GastronomyCartService } from "./GastronomyCartService";
import type { MenuItemWithRelations } from "../types/menu";

/**
 * Onda 299A — fronteira de dinheiro do carrinho comum, fail-closed.
 *
 * A 291A fechou a pizza; o caminho comum continuava: ajuste de variante
 * maior que o preco base clampava a unidade a 0 (item gratis silencioso,
 * e a integridade do checkout da 288A aceita linha 0 como legitima),
 * quantidade invalida era distorcida (0/-2 viram 1, 1.5 vira 1, Infinity
 * gera subtotal Infinity que o recalculo zera = gratis) e quantidade de
 * adicional NaN passava pelo clamp e envenenava o subtotal com NaN.
 * Desconto legitimo (ajuste negativo sem negativar a unidade, inclusive
 * ate zero exato) e quantidade omitida (=1) continuam valendo.
 */
function makeItem(
  overrides: Partial<MenuItemWithRelations> = {},
): MenuItemWithRelations {
  return {
    id: "item-1",
    category_id: "category-1",
    category: { id: "category-1", is_available: true },
    name: "Prato do dia",
    description: null,
    base_price: 32,
    image_url: null,
    is_vegetarian: false,
    is_vegan: false,
    is_gluten_free: false,
    is_lactose_free: false,
    is_spicy: false,
    is_available: true,
    is_featured: false,
    display_order: 1,
    metadata: {},
    created_at: "2026-04-08T00:00:00.000Z",
    updated_at: "2026-04-08T00:00:00.000Z",
    variants: [
      {
        id: "variant-promo",
        item_id: "item-1",
        name: "Promo",
        price_adjustment: -40,
        is_default: true,
        is_available: true,
        display_order: 1,
        created_at: "2026-04-08T00:00:00.000Z",
        updated_at: "2026-04-08T00:00:00.000Z",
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
        created_at: "2026-04-08T00:00:00.000Z",
        updated_at: "2026-04-08T00:00:00.000Z",
      },
    ],
    ...overrides,
  } as MenuItemWithRelations;
}

describe("GastronomyCartService — dinheiro fail-closed (onda 299A)", () => {
  it("ajuste de variante que negativa a unidade recusa, nao clamp para gratis", () => {
    expect(() =>
      GastronomyCartService.buildCartItem({
        item: makeItem(),
        variant_id: "variant-promo",
      }),
    ).toThrow(/Preço inválido/);
  });

  it("desconto legitimo ate zero exato continua valendo", () => {
    const item = makeItem();
    item.variants = [{ ...item.variants![0], price_adjustment: -32 }];

    const cartItem = GastronomyCartService.buildCartItem({
      item,
      variant_id: "variant-promo",
    });

    expect(cartItem.subtotal).toBe(0);
  });

  it("quantidade invalida recusa, nao distorce o total", () => {
    const item = makeItem({ variants: [], addons: [] });
    for (const quantity of [Number.NaN, Number.POSITIVE_INFINITY, 0, -2, 1.5]) {
      expect(() =>
        GastronomyCartService.buildCartItem({ item, quantity }),
      ).toThrow(/Quantidade inválida/);
    }
    expect(
      GastronomyCartService.buildCartItem({ item, quantity: 2 }).subtotal,
    ).toBe(64);
    expect(GastronomyCartService.buildCartItem({ item }).quantity).toBe(1);
  });

  it("quantidade de adicional invalida recusa, nao envenena o subtotal", () => {
    const item = makeItem({ variants: [] });
    for (const quantity of [Number.NaN, Number.POSITIVE_INFINITY, -1, 0.5]) {
      expect(() =>
        GastronomyCartService.buildCartItem({
          item,
          addon_quantities: { "addon-cheese": quantity },
        }),
      ).toThrow(/Quantidade inválida/);
    }
    expect(
      GastronomyCartService.buildCartItem({
        item,
        addon_quantities: { "addon-cheese": 2 },
      }).subtotal,
    ).toBe(42);
    expect(
      GastronomyCartService.buildCartItem({
        item,
        addon_quantities: { "addon-cheese": 0 },
      }).addons,
    ).toHaveLength(0);
  });
});
