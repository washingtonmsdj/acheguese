import { describe, expect, it } from "vitest";

import { GastronomyCartService } from "./GastronomyCartService";
import type { CartItem } from "../types/menu";

function provenItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    line_id: "line-1",
    item_id: "item-1",
    name: "Pizza Grande",
    base_price: 50,
    quantity: 2,
    addons: [{ addon_id: "addon-1", name: "Borda", price: 5, quantity: 1 }],
    subtotal: 105,
    ...overrides,
  };
}

const append = (cart_item: CartItem, delivery_fee = 7) =>
  GastronomyCartService.appendItem(null, {
    business_id: "business-1",
    delivery_fee,
    cart_item,
  });

describe("appendItem prova linha pre-montada (onda 306A)", () => {
  it("aceita linha coerente e soma taxa provada", () => {
    const cart = append(provenItem());
    expect(cart.subtotal).toBe(105);
    expect(cart.total).toBe(112);
  });

  it("subtotal NaN/negativo nao entra (antes zerava = item gratis)", () => {
    expect(() => append(provenItem({ subtotal: Number.NaN }))).toThrow(/preco invalido/);
    expect(() => append(provenItem({ subtotal: -105 }))).toThrow(/preco invalido/);
  });

  it("subtotal divergente da formula nao entra (desconto inventado)", () => {
    expect(() => append(provenItem({ subtotal: 10 }))).toThrow(/preco invalido/);
    expect(() => append(provenItem({ subtotal: 200 }))).toThrow(/preco invalido/);
  });

  it("quantidade invalida e adicional sem prova nao entram", () => {
    expect(() => append(provenItem({ quantity: 0, subtotal: 5 }))).toThrow(/preco invalido/);
    expect(() => append(provenItem({ quantity: 1.5, subtotal: 80 }))).toThrow(/preco invalido/);
    expect(() =>
      append(provenItem({ addons: [{ addon_id: "a", name: "X", price: -5, quantity: 1 }], subtotal: 95 })),
    ).toThrow();
    expect(() =>
      append(provenItem({ variant: { variant_id: "v", name: "Promo", price_adjustment: -60 }, subtotal: 5 })),
    ).toThrow(/preco invalido/);
  });

  it("taxa de entrega suja nao vira entrega gratis; retirada ignora taxa", () => {
    expect(() => append(provenItem(), Number.NaN)).toThrow(/Taxa de entrega invalida/);
    expect(() => append(provenItem(), -7)).toThrow(/Taxa de entrega invalida/);
    const takeout = GastronomyCartService.appendItem(null, {
      business_id: "business-1",
      delivery_fee: Number.NaN,
      fulfillment_mode: "takeout",
      cart_item: provenItem(),
    });
    expect(takeout.delivery_fee).toBe(0);
    expect(takeout.total).toBe(105);
  });
});
