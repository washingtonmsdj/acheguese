import { describe, expect, it } from "vitest";
import { buildDeliveryPricingSnapshot } from "@/core/mobility/delivery/order/sourceMetadata";

const validInput = {
  itemsSubtotal: 49.999,
  feeChargedToCustomer: 10.001,
  orderTotal: 60,
  courierCost: 5.555,
  margin: 4.446,
};

describe("buildDeliveryPricingSnapshot (onda 23)", () => {
  it("snapshot valido sai identico: arredonda, zero e preco provado, finalized_at passa", () => {
    expect(buildDeliveryPricingSnapshot(validInput)).toEqual({
      items_subtotal: 50,
      fee_charged_to_customer: 10,
      order_total: 60,
      courier_cost: 5.55,
      margin: 4.45,
      currency: "BRL",
    });

    expect(
      buildDeliveryPricingSnapshot({
        itemsSubtotal: 0,
        feeChargedToCustomer: 0,
        orderTotal: 0,
        finalizedAt: "2026-12-12T00:00:00.000Z",
      }),
    ).toEqual({
      items_subtotal: 0,
      fee_charged_to_customer: 0,
      order_total: 0,
      courier_cost: null,
      margin: null,
      currency: "BRL",
      finalized_at: "2026-12-12T00:00:00.000Z",
    });
  });

  it("campo obrigatorio NaN nao nasce: lanca em vez de gravar NaN", () => {
    expect(() =>
      buildDeliveryPricingSnapshot({ ...validInput, itemsSubtotal: Number.NaN }),
    ).toThrow();
    expect(() =>
      buildDeliveryPricingSnapshot({ ...validInput, feeChargedToCustomer: Number.NaN }),
    ).toThrow();
    expect(() =>
      buildDeliveryPricingSnapshot({ ...validInput, orderTotal: Number.NaN }),
    ).toThrow();
  });

  it("campo obrigatorio infinito nao nasce: lanca em vez de gravar Infinity", () => {
    expect(() =>
      buildDeliveryPricingSnapshot({ ...validInput, itemsSubtotal: Number.POSITIVE_INFINITY }),
    ).toThrow();
    expect(() =>
      buildDeliveryPricingSnapshot({ ...validInput, orderTotal: Number.POSITIVE_INFINITY }),
    ).toThrow();
  });

  it("campo obrigatorio negativo nao nasce: lanca em vez de virar desconto inventado", () => {
    expect(() =>
      buildDeliveryPricingSnapshot({ ...validInput, itemsSubtotal: -0.01 }),
    ).toThrow();
    expect(() =>
      buildDeliveryPricingSnapshot({ ...validInput, feeChargedToCustomer: -7 }),
    ).toThrow();
    expect(() =>
      buildDeliveryPricingSnapshot({ ...validInput, orderTotal: -100 }),
    ).toThrow();
  });

  it("courier_cost sem prova vira ausencia (null), nunca custo negativo nem NaN", () => {
    expect(
      buildDeliveryPricingSnapshot({ ...validInput, courierCost: -5 }).courier_cost,
    ).toBeNull();
    expect(
      buildDeliveryPricingSnapshot({ ...validInput, courierCost: Number.NaN }).courier_cost,
    ).toBeNull();
    expect(
      buildDeliveryPricingSnapshot({ ...validInput, courierCost: Number.POSITIVE_INFINITY })
        .courier_cost,
    ).toBeNull();
    expect(
      buildDeliveryPricingSnapshot({ ...validInput, courierCost: 0 }).courier_cost,
    ).toBe(0);
  });

  it("margin negativa finita e prejuizo real e segue valendo; sem prova vira null", () => {
    expect(buildDeliveryPricingSnapshot({ ...validInput, margin: -3.333 }).margin).toBe(-3.33);
    expect(
      buildDeliveryPricingSnapshot({ ...validInput, margin: Number.NaN }).margin,
    ).toBeNull();
    expect(
      buildDeliveryPricingSnapshot({ ...validInput, margin: Number.POSITIVE_INFINITY }).margin,
    ).toBeNull();
  });
});
