import { describe, expect, it } from "vitest";

import {
  buildCheckoutDeliveryAddress,
  buildCheckoutOrderNotes,
  isCashChangeForValid,
  isPlatformCourierCheckoutAvailable,
  parseCashChangeForCents,
  resolveDeliveryFeeForFulfillment,
  isPlatformCourierUnavailableForCheckout,
  isCheckoutSubmitDisabled,
  isStructuredDeliveryDestinationReady,
  resolveCheckoutOpeningGate,
  resolveAcceptedPaymentMethods,
  resolveCheckoutPaymentOptions,
  isCheckoutSubmitDisabled,
} from "./checkoutRules";
import type { GastronomyBusiness } from "../types/gastronomy";
import type { DeliveryDestination } from "../utils/deliveryDestination";

function businessWithMetadata(
  metadata: Record<string, unknown>,
): GastronomyBusiness {
  return {
    business_data_id: "business-1",
    name: "Pizzaria Teste",
    slug: "pizzaria-teste",
    gastronomy_profile: {
      id: "profile-1",
      business_id: "business-1",
      cuisine_type: "pizza",
      cuisine_subtypes: [],
      price_range: "$$",
      delivery_enabled: true,
      takeout_enabled: true,
      dine_in_enabled: true,
      delivery_fee: 7,
      accepts_reservations: false,
      has_parking: false,
      has_wifi: false,
      has_accessibility: false,
      has_kids_area: false,
      has_live_music: false,
      status: "approved",
      metadata,
      created_at: "2026-07-03T00:00:00.000Z",
      updated_at: "2026-07-03T00:00:00.000Z",
    },
  } as unknown as GastronomyBusiness;
}

const destination: DeliveryDestination = {
  source: "manual_address",
  latitude: -12.99,
  longitude: -38.49,
  label: "Rua Teste, 123",
  street: "Rua Teste",
  neighborhood: "Centro",
  city: "Salvador",
  state: "BA",
  postalCode: "40000-000",
  updatedAt: "2026-07-03T00:00:00.000Z",
};

describe("checkoutRules", () => {
  it("builds payment options from one shared rule per fulfillment mode", () => {
    const business = businessWithMetadata({
      delivery_fulfillment_mode: "merchant_own_fleet",
      accepted_payment_methods: ["pix", "card_on_delivery", "cash"],
    });

    expect(resolveCheckoutPaymentOptions(business, "delivery")).toEqual([
      { value: "pix", label: "PIX na entrega" },
      { value: "card_on_delivery", label: "Cartão na entrega" },
      { value: "cash", label: "Dinheiro na entrega" },
    ]);
    expect(resolveCheckoutPaymentOptions(business, "takeout")).toContainEqual({
      value: "card_on_delivery",
      label: "Cartão na retirada",
    });
  });

  it("pagamento: ausente usa trio padrao, configurado vazio/invalido e fail-closed", () => {
    // Nao configurado: comportamento historico do setup.
    expect([...resolveAcceptedPaymentMethods(businessWithMetadata({}))].sort()).toEqual(
      ["card_on_delivery", "cash", "pix"],
    );
    // Loja desmarcou tudo no setup (array vazio salvo): nenhuma forma inventada.
    expect(resolveAcceptedPaymentMethods(businessWithMetadata({ accepted_payment_methods: [] })).size).toBe(0);
    expect(resolveCheckoutPaymentOptions(businessWithMetadata({ accepted_payment_methods: [] }), "delivery")).toEqual([]);
    // So metodo fora da allowlist / valor corrompido: idem, sem fallback.
    expect(resolveAcceptedPaymentMethods(businessWithMetadata({ accepted_payment_methods: ["credit_card"] })).size).toBe(0);
    expect(resolveAcceptedPaymentMethods(businessWithMetadata({ accepted_payment_methods: "pix" })).size).toBe(0);
    expect(resolveAcceptedPaymentMethods(businessWithMetadata({ accepted_payment_methods: null })).size).toBe(0);
    // Configurado valido segue respeitado (normalizado).
    expect([...resolveAcceptedPaymentMethods(businessWithMetadata({ accepted_payment_methods: [" PIX "] }))]).toEqual(["pix"]);
  });

  it("sem opcao de pagamento o submit fica desabilitado", () => {
    const base = {
      hasCart: true,
      minimumOrderReached: true,
      isSubmitting: false,
      hasActiveProfile: true,
      availableFulfillmentModes: ["takeout"] as const,
      platformCourierUnavailable: false,
      requiresDeliveryDestination: false,
      hasDeliveryDestination: false,
      structuredDeliveryReady: false,
    };
    expect(isCheckoutSubmitDisabled({ ...base, availableFulfillmentModes: [...base.availableFulfillmentModes], hasPaymentOption: false })).toBe(true);
    expect(isCheckoutSubmitDisabled({ ...base, availableFulfillmentModes: [...base.availableFulfillmentModes], hasPaymentOption: true })).toBe(false);
  });

  it("requires structured address fields before delivery checkout", () => {
    expect(isStructuredDeliveryDestinationReady(destination, "")).toBe(false);
    expect(isStructuredDeliveryDestinationReady(destination, "123")).toBe(true);
  });

  it("builds checkout delivery payload and notes consistently", () => {
    expect(
      buildCheckoutDeliveryAddress(destination, {
        streetNumber: "123",
        complement: "Apto 2",
        referencePoint: "Portaria",
        recipientName: "Maria",
        recipientPhone: "71999999999",
      }),
    ).toMatchObject({
      id: "destination:manual_address",
      postal_code: "40000-000",
      number: "123",
      complement: "Apto 2",
      reference: "Portaria",
      recipient_name: "Maria",
      phone: "71999999999",
    });

    expect(
      buildCheckoutOrderNotes({
        paymentMethod: "cash",
        cashChangeFor: "100,00",
        customerNotes: "Sem cebola",
        deliveryDestination: destination,
        streetNumber: "123",
        complement: "Apto 2",
        referencePoint: "Portaria",
      }),
    ).toBe(
      "Troco para: R$ 100,00 | Sem cebola | CEP: 40000-000 | Rua: Rua Teste | Número: 123 | Complemento: Apto 2 | Referência: Portaria",
    );
  });

  it("troco fail-closed: parse, teto e conferência com o total", () => {
    expect(parseCashChangeForCents("100,00")).toBe(10000);
    expect(parseCashChangeForCents("1.250,50")).toBe(125050);
    expect(parseCashChangeForCents("abc")).toBeNull();
    expect(parseCashChangeForCents("-50")).toBeNull();
    expect(parseCashChangeForCents("999999999")).toBeNull();
    expect(isCashChangeForValid({ paymentMethod: "cash", cashChangeFor: "", total: 80 })).toBe(true);
    expect(isCashChangeForValid({ paymentMethod: "cash", cashChangeFor: "50", total: 80 })).toBe(false);
    expect(isCashChangeForValid({ paymentMethod: "cash", cashChangeFor: "100", total: 80 })).toBe(true);
    expect(isCashChangeForValid({ paymentMethod: "pix", cashChangeFor: "abc", total: 80 })).toBe(true);
    // Texto livre não entra na nota do pedido.
    expect(buildCheckoutOrderNotes({ paymentMethod: "cash", cashChangeFor: "abc | injetado", customerNotes: "" })).toBeUndefined();
  });

  it("taxa de entrega suja nunca vira desconto nem NaN", () => {
    const dirty = businessWithMetadata({});
    dirty.gastronomy_profile.delivery_fee = -5;
    expect(resolveDeliveryFeeForFulfillment(dirty, "delivery")).toBe(0);
    dirty.gastronomy_profile.delivery_fee = Number.NaN;
    expect(resolveDeliveryFeeForFulfillment(dirty, "delivery")).toBe(0);
  });

  it("keeps platform courier blocked in the official gastronomy checkout", () => {
    const business = businessWithMetadata({
      delivery_fulfillment_mode: "platform_courier",
    });

    expect(isPlatformCourierCheckoutAvailable()).toBe(false);
    expect(isPlatformCourierUnavailableForCheckout(business, "delivery")).toBe(
      true,
    );
    expect(isPlatformCourierUnavailableForCheckout(business, "takeout")).toBe(
      false,
    );
  });

  it("loja fechada pelo horario do Gestor nao vende; sem horario nao bloqueia", () => {
    const business = businessWithMetadata({});
    business.horario_funcionamento = {
      sexta: { open: "18:00", close: "23:00", closed: false },
    };
    const fridayNight = new Date(2026, 8, 25, 19, 0);
    const fridayMorning = new Date(2026, 8, 25, 10, 0);

    expect(resolveCheckoutOpeningGate(business, fridayNight)).toEqual({
      state: "open",
      canOrder: true,
      message: null,
    });
    expect(resolveCheckoutOpeningGate(business, fridayMorning)).toEqual({
      state: "closed",
      canOrder: false,
      message: "Loja fechada agora. Abre às 18:00.",
    });

    business.horario_funcionamento = undefined;
    expect(resolveCheckoutOpeningGate(business, fridayMorning)).toEqual({
      state: "unknown",
      canOrder: true,
      message: null,
    });

    const base = {
      hasCart: true,
      minimumOrderReached: true,
      isSubmitting: false,
      hasActiveProfile: true,
      availableFulfillmentModes: ["takeout" as const],
      platformCourierUnavailable: false,
      requiresDeliveryDestination: false,
      hasDeliveryDestination: false,
      structuredDeliveryReady: false,
    };
    expect(isCheckoutSubmitDisabled({ ...base, openingState: "closed" })).toBe(true);
    expect(isCheckoutSubmitDisabled({ ...base, openingState: "open" })).toBe(false);
    expect(isCheckoutSubmitDisabled({ ...base, openingState: "unknown" })).toBe(false);
  });
});
