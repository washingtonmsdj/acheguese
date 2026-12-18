import { describe, expect, it } from "vitest";

import type { Cart } from "../types/menu";
import { resolveEligibilityDeliveryFee } from "./eligibilityDeliveryFee";

function cartWith(overrides: Partial<Cart> = {}): Cart {
  return {
    business_id: "business-1",
    fulfillment_mode: "delivery",
    items: [],
    subtotal: 50,
    delivery_fee: 5,
    total: 55,
    ...overrides,
  };
}

describe("resolveEligibilityDeliveryFee (onda 292A)", () => {
  it("taxa da area diferente corrige carrinho e marca alteracao para reconfirmar", () => {
    const resolution = resolveEligibilityDeliveryFee(cartWith(), 8);
    expect(resolution).not.toBeNull();
    expect(resolution?.feeChanged).toBe(true);
    expect(resolution?.cart.delivery_fee).toBe(8);
    expect(resolution?.cart.total).toBe(58);
    expect(resolution?.cart.subtotal).toBe(50);
  });

  it("taxa da area menor tambem corrige (nunca cobra a generica maior)", () => {
    const resolution = resolveEligibilityDeliveryFee(cartWith(), 0);
    expect(resolution?.feeChanged).toBe(true);
    expect(resolution?.cart.delivery_fee).toBe(0);
    expect(resolution?.cart.total).toBe(50);
  });

  it("taxa igual a exibida segue sem alteracao", () => {
    const cart = cartWith();
    const resolution = resolveEligibilityDeliveryFee(cart, 5);
    expect(resolution?.feeChanged).toBe(false);
    expect(resolution?.cart).toBe(cart);
  });

  it("taxa ausente na elegibilidade nao inventa nem bloqueia", () => {
    const cart = cartWith();
    expect(resolveEligibilityDeliveryFee(cart, null)?.cart).toBe(cart);
    expect(resolveEligibilityDeliveryFee(cart, undefined)?.feeChanged).toBe(false);
  });

  it("taxa invalida e fail-closed, nunca gratis/desconto", () => {
    expect(resolveEligibilityDeliveryFee(cartWith(), -5)).toBeNull();
    expect(resolveEligibilityDeliveryFee(cartWith(), Number.NaN)).toBeNull();
    expect(resolveEligibilityDeliveryFee(cartWith(), Number.POSITIVE_INFINITY)).toBeNull();
  });
});
