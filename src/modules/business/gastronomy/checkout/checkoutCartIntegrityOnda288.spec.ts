import { describe, expect, it } from "vitest";

import type { Cart } from "../types/menu";
import {
  assertCheckoutCartIntegrity,
  assertCheckoutDeliveryFeeMatchesEligibility,
} from "./checkoutCartIntegrity";

function cartWith(overrides: Partial<Cart> = {}): Cart {
  return {
    business_id: "business-1",
    fulfillment_mode: "delivery",
    items: [
      {
        item_id: "item-1",
        name: "Pizza",
        base_price: 50,
        quantity: 1,
        addons: [],
        subtotal: 50,
      },
    ],
    subtotal: 50,
    delivery_fee: 5,
    total: 55,
    ...overrides,
  };
}

describe("assertCheckoutCartIntegrity (onda 288A)", () => {
  it("libera carrinho coerente de entrega e de retirada", () => {
    expect(() =>
      assertCheckoutCartIntegrity(cartWith(), "delivery"),
    ).not.toThrow();
    expect(() =>
      assertCheckoutCartIntegrity(
        cartWith({ delivery_fee: 0, total: 50 }),
        "takeout",
      ),
    ).not.toThrow();
  });

  it("bloqueia total menor que subtotal + taxa (desconto inventado)", () => {
    expect(() =>
      assertCheckoutCartIntegrity(cartWith({ total: 40 }), "delivery"),
    ).toThrow(/totais do carrinho divergem/);
  });

  it("bloqueia total maior e subtotal divergente da soma das linhas", () => {
    expect(() =>
      assertCheckoutCartIntegrity(cartWith({ total: 60 }), "delivery"),
    ).toThrow(/totais do carrinho divergem/);
    expect(() =>
      assertCheckoutCartIntegrity(
        cartWith({ subtotal: 60, total: 65 }),
        "delivery",
      ),
    ).toThrow(/totais do carrinho divergem/);
  });

  it("bloqueia taxa de entrega em retirada/no local", () => {
    expect(() => assertCheckoutCartIntegrity(cartWith(), "takeout")).toThrow(
      /nao podem ter taxa de entrega/,
    );
  });

  it("bloqueia valores nao provados (NaN, negativo, linha invalida)", () => {
    expect(() =>
      assertCheckoutCartIntegrity(cartWith({ total: Number.NaN }), "delivery"),
    ).toThrow(/totais do carrinho divergem/);
    expect(() =>
      assertCheckoutCartIntegrity(cartWith({ delivery_fee: -5, total: 45 }), "delivery"),
    ).toThrow(/totais do carrinho divergem/);
    const badLine = cartWith();
    badLine.items = [{ ...badLine.items[0], subtotal: -50 }];
    expect(() => assertCheckoutCartIntegrity(badLine, "delivery")).toThrow(
      /totais do carrinho divergem/,
    );
  });
});

describe("assertCheckoutDeliveryFeeMatchesEligibility (onda 288A)", () => {
  it("taxa igual a da area passa; taxa ausente nao inventa bloqueio", () => {
    expect(() =>
      assertCheckoutDeliveryFeeMatchesEligibility(cartWith(), 5),
    ).not.toThrow();
    expect(() =>
      assertCheckoutDeliveryFeeMatchesEligibility(cartWith(), null),
    ).not.toThrow();
    expect(() =>
      assertCheckoutDeliveryFeeMatchesEligibility(cartWith(), undefined),
    ).not.toThrow();
  });

  it("taxa divergente da area bloqueia mostrando a taxa atual", () => {
    expect(() =>
      assertCheckoutDeliveryFeeMatchesEligibility(
        cartWith({ delivery_fee: 0, total: 50 }),
        8,
      ),
    ).toThrow(/taxa de entrega mudou para R\$\s?8,00/);
  });

  it("taxa autoritativa nao provada e fail-closed", () => {
    expect(() =>
      assertCheckoutDeliveryFeeMatchesEligibility(cartWith(), Number.NaN),
    ).toThrow(/confirmar a taxa de entrega/);
    expect(() =>
      assertCheckoutDeliveryFeeMatchesEligibility(cartWith(), -1),
    ).toThrow(/confirmar a taxa de entrega/);
  });
});
