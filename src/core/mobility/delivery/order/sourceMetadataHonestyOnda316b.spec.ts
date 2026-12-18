import { describe, expect, it } from "vitest";

import {
  asDeliveryOrderSourceMetadata,
  buildDeliveryPricingSnapshot,
  parseDeliveryPricingSnapshot,
} from "./sourceMetadata";

const pricing = {
  items_subtotal: 100,
  fee_charged_to_customer: 12.5,
  order_total: 112.5,
  courier_cost: 8,
  margin: 4.5,
  currency: "BRL",
};

describe("sourceMetadata honesty (onda316b mobilidade1)", () => {
  it("campos declarados fora do tipo viram ausencia, nunca fato", () => {
    const parsed = asDeliveryOrderSourceMetadata("gastronomy", {
      business_name: { nome: "Loja" },
      customer_name: 42,
      customer_phone: ["71999999999"],
      delivery_address: "   ",
      delivery_city: "Salvador",
      delivery_enabled: "false",
      delivery_lat: "-12.97",
      delivery_lng: -38.5,
    } as never);

    expect(parsed.business_name).toBeNull();
    expect(parsed.customer_name).toBeNull();
    expect(parsed.customer_phone).toBeNull();
    expect(parsed.delivery_address).toBeNull();
    expect(parsed.delivery_city).toBe("Salvador");
    // "false" textual e truthy: nao prova entrega habilitada nem desabilitada.
    expect(parsed.delivery_enabled).toBeNull();
    // Par quebrado (lat textual) nao e localizacao: os dois caem.
    expect(parsed.delivery_lat).toBeNull();
    expect(parsed.delivery_lng).toBeNull();
  });

  it("coordenada fora do globo ou meio par cai; par provado passa", () => {
    const fora = asDeliveryOrderSourceMetadata("business", {
      delivery_lat: 999,
      delivery_lng: -38.5,
    });
    expect(fora.delivery_lat).toBeNull();
    expect(fora.delivery_lng).toBeNull();

    const meio = asDeliveryOrderSourceMetadata("business", {
      delivery_lat: -12.97,
      delivery_lng: null,
    });
    expect(meio.delivery_lat).toBeNull();
    expect(meio.delivery_lng).toBeNull();

    const ok = asDeliveryOrderSourceMetadata("business", {
      delivery_lat: -12.97,
      delivery_lng: -38.5,
      delivery_enabled: false,
    });
    expect(ok.delivery_lat).toBe(-12.97);
    expect(ok.delivery_lng).toBe(-38.5);
    expect(ok.delivery_enabled).toBe(false);
  });

  it("metadata que nao e objeto nao vira metadata por spread", () => {
    expect(asDeliveryOrderSourceMetadata("gastronomy", [] as never)).toEqual({});
    expect(
      asDeliveryOrderSourceMetadata("gastronomy", "lixo" as never),
    ).toEqual({});
  });

  it("finalized_at ilegivel nao e carimbo provado", () => {
    expect(
      parseDeliveryPricingSnapshot({ ...pricing, finalized_at: "lixo" }),
    ).not.toHaveProperty("finalized_at");
    expect(
      parseDeliveryPricingSnapshot({
        ...pricing,
        finalized_at: "2026-12-18T09:00:00.000Z",
      })?.finalized_at,
    ).toBe("2026-12-18T09:00:00.000Z");

    const built = buildDeliveryPricingSnapshot({
      itemsSubtotal: 100,
      feeChargedToCustomer: 12.5,
      orderTotal: 112.5,
      finalizedAt: "ontem",
    });
    expect(built).not.toHaveProperty("finalized_at");
  });
});
