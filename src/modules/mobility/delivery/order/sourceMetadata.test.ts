import { describe, expect, it } from "vitest";

import {
  asDeliveryOrderSourceMetadata,
  buildDeliveryPricingSnapshot,
  parseDeliveryPricingSnapshot,
} from "@/core/mobility/delivery/order/sourceMetadata";

describe("sourceMetadata SSOT", () => {
  it("builds normalized delivery pricing snapshot", () => {
    const snapshot = buildDeliveryPricingSnapshot({
      itemsSubtotal: 49.999,
      feeChargedToCustomer: 10.001,
      orderTotal: 60.0,
      courierCost: 5.555,
      margin: 4.446,
    });

    expect(snapshot).toEqual({
      items_subtotal: 50,
      fee_charged_to_customer: 10,
      order_total: 60,
      courier_cost: 5.55,
      margin: 4.45,
      currency: "BRL",
    });
  });

  it("parses delivery metadata for all supported source types", () => {
    const metadata = {
      delivery_fee_customer: 12.5,
      delivery_pricing: {
        items_subtotal: 100,
        fee_charged_to_customer: 12.5,
        order_total: 112.5,
        courier_cost: 8,
        margin: 4.5,
        currency: "BRL" as const,
      },
    };

    const gastronomy = asDeliveryOrderSourceMetadata("gastronomy", metadata);
    const business = asDeliveryOrderSourceMetadata("business", metadata);
    const service = asDeliveryOrderSourceMetadata("service", metadata);

    expect(gastronomy.delivery_fee_customer).toBe(12.5);
    expect(business.delivery_pricing?.courier_cost).toBe(8);
    expect(service.delivery_pricing?.margin).toBe(4.5);
  });

  it("returns empty object for unsupported source type", () => {
    const result = asDeliveryOrderSourceMetadata("manual", {
      delivery_fee_customer: 9,
    });

    expect(result).toEqual({});
  });
});

describe("delivery_pricing fail-closed (pagamentos/mappers onda10)", () => {
  const pricing = {
    items_subtotal: 100, fee_charged_to_customer: 12.5, order_total: 112.5,
    courier_cost: 8, margin: 4.5, currency: "BRL",
  };
  it("snapshot valido passa; margem negativa que fecha passa", () => {
    expect(parseDeliveryPricingSnapshot(pricing)?.margin).toBe(4.5);
    expect(parseDeliveryPricingSnapshot({ ...pricing, courier_cost: 20, margin: -7.5 })?.margin).toBe(-7.5);
  });
  it("dinheiro negativo/>2 casas/margem divergente = null, nunca exibido", () => {
    expect(parseDeliveryPricingSnapshot({ ...pricing, fee_charged_to_customer: -1 })).toBeNull();
    expect(parseDeliveryPricingSnapshot({ ...pricing, order_total: 112.505 })).toBeNull();
    expect(parseDeliveryPricingSnapshot({ ...pricing, courier_cost: -8, margin: 20.5 })).toBeNull();
    expect(parseDeliveryPricingSnapshot({ ...pricing, margin: 99 })).toBeNull();
    expect(parseDeliveryPricingSnapshot({ ...pricing, currency: "USD" })).toBeNull();
    expect(parseDeliveryPricingSnapshot("lixo")).toBeNull();
  });
  it("metadata: campo de dinheiro corrompido cai para null, resto preserva", () => {
    const parsed = asDeliveryOrderSourceMetadata("gastronomy", {
      customer_name: "Ana",
      delivery_fee_customer: -5,
      delivery_order_total: 112.5,
      delivery_pricing: { ...pricing, margin: 99 },
    });
    expect(parsed.customer_name).toBe("Ana");
    expect(parsed.delivery_fee_customer).toBeNull();
    expect(parsed.delivery_order_total).toBe(112.5);
    expect(parsed.delivery_pricing).toBeNull();
  });
  it("builder rejeita obrigatorio negativo e margem divergente; opcional sem prova vira null", () => {
    expect(() => buildDeliveryPricingSnapshot({
      itemsSubtotal: 100, feeChargedToCustomer: -1, orderTotal: 99,
    })).toThrow(/fee_charged_to_customer/);
    // Opcional corrompido nao derruba o snapshot nem vira valor: custo
    // e margem (que nasceu dele) caem para ausencia declarada.
    const snapshot = buildDeliveryPricingSnapshot({
      itemsSubtotal: 100, feeChargedToCustomer: 10, orderTotal: 110,
      courierCost: -5, margin: 15,
    });
    expect(snapshot.courier_cost).toBeNull();
    expect(snapshot.margin).toBeNull();
    expect(() => buildDeliveryPricingSnapshot({
      itemsSubtotal: 100, feeChargedToCustomer: 10, orderTotal: 110,
      courierCost: 8, margin: 99,
    })).toThrow(/margin/);
  });
});
