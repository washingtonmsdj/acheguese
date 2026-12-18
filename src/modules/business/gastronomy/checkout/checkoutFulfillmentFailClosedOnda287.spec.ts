import { beforeEach, describe, expect, it, vi } from "vitest";

import { assertCheckoutFulfillmentMode } from "./checkoutRules";
import { GastronomyCheckoutService } from "../services/GastronomyCheckoutService";
import { DeliveryAreaService } from "@/core/business/services/GastronomyDeliveryAreaService";
import { GastronomyOrderOriginAdapter } from "@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter";
import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";
import type { GastronomyBusiness } from "../types/gastronomy";

// Recheck fresco (278/281/280): item disponivel pelo preco do snapshot,
// categoria ativa e negocio ativo sem horario provado.
vi.mock("@/core/business/services/menu.queries", () => ({
  getMenuItem: vi.fn(async () => ({
    id: "item-1",
    name: "Pizza",
    base_price: 50,
    is_available: true,
    metadata: {},
    variants: [],
    addons: [],
  })),
  getMenusByBusiness: vi.fn(async () => [{ id: "menu-1" }]),
  getMenuWithCategories: vi.fn(async () => ({
    id: "menu-1",
    categories: [
      {
        id: "cat-1",
        is_available: true,
        items: [{ id: "item-1", category_id: "cat-1", is_available: true }],
      },
    ],
  })),
}));
vi.mock("@/core/business/services/gastronomy.queries", () => ({
  getGastronomyBusiness: vi.fn(async () => ({ business_data_id: "business-1" })),
}));
vi.mock("@/core/business/services/GastronomyDeliveryAreaService", () => ({
  DeliveryAreaService: { checkEligibility: vi.fn() },
}));

vi.mock(
  "@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter",
  () => ({ GastronomyOrderOriginAdapter: { toCreateOrderInput: vi.fn() } }),
);

vi.mock("@/core/mobility/delivery/services/OrderDeliverySSOTService", () => ({
  OrderDeliverySSOTService: { createOrder: vi.fn() },
}));

const mockedDeliveryAreaService = vi.mocked(DeliveryAreaService);
const mockedAdapter = vi.mocked(GastronomyOrderOriginAdapter);
const mockedOrderDeliverySSOTService = vi.mocked(OrderDeliverySSOTService);

/**
 * Onda 287A — modo de recebimento desabilitado nao vira outro em silencio.
 * Na base, hook e servico normalizavam o modo pedido: cliente que
 * confirmou entrega numa loja que desligou a entrega (checkout aberto /
 * dado fresco no submit) gerava pedido de retirada sem aviso, e loja sem
 * nenhum modo habilitado ganhava um "dine_in" inventado de exibicao.
 */
function businessWithModes(modes: {
  delivery: boolean;
  takeout: boolean;
  dineIn: boolean;
}): GastronomyBusiness {
  return {
    business_data_id: "business-1",
    profile_id: "merchant-profile-1",
    name: "Pizzaria Teste",
    gastronomy_profile: {
      cuisine_type: "pizza",
      delivery_enabled: modes.delivery,
      takeout_enabled: modes.takeout,
      dine_in_enabled: modes.dineIn,
      minimum_order: null,
      metadata: {},
    },
  } as unknown as GastronomyBusiness;
}

const cart = {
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
} as const;

const deliverySnapshot = {
  postal_code: "40000-000",
  street: "Rua A",
  number: "123",
  neighborhood: "Centro",
  city: "Salvador",
  state: "BA",
};

describe("assertCheckoutFulfillmentMode (onda 287A)", () => {
  it("modo pedido habilitado passa; sem pedido vale o primeiro habilitado", () => {
    const business = businessWithModes({
      delivery: false,
      takeout: true,
      dineIn: true,
    });
    expect(assertCheckoutFulfillmentMode(business, "dine_in")).toBe("dine_in");
    expect(assertCheckoutFulfillmentMode(business)).toBe("takeout");
    expect(assertCheckoutFulfillmentMode(business, null)).toBe("takeout");
  });

  it("modo pedido desabilitado rejeita em vez de trocar em silencio", () => {
    const business = businessWithModes({
      delivery: false,
      takeout: true,
      dineIn: false,
    });
    expect(() => assertCheckoutFulfillmentMode(business, "delivery")).toThrow(
      "não está aceitando pedidos para entrega",
    );
  });

  it("nenhum modo habilitado rejeita, sem inventar dine_in", () => {
    const business = businessWithModes({
      delivery: false,
      takeout: false,
      dineIn: false,
    });
    expect(() => assertCheckoutFulfillmentMode(business)).toThrow(
      "não está aceitando pedidos no momento",
    );
    expect(() => assertCheckoutFulfillmentMode(business, "takeout")).toThrow(
      "não está aceitando pedidos no momento",
    );
  });
});

describe("GastronomyCheckoutService fulfillment fail-closed (onda 287A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedDeliveryAreaService.checkEligibility.mockResolvedValue({
      data: { is_eligible: true, area: null, message: null },
      error: null,
    } as never);
    mockedAdapter.toCreateOrderInput.mockReturnValue({ id: "draft" } as never);
    mockedOrderDeliverySSOTService.createOrder.mockResolvedValue({
      success: true,
      data: { id: "order-1" },
      error: null,
    } as never);
  });

  it("entrega desligada nao cria pedido de retirada em silencio", async () => {
    await expect(
      GastronomyCheckoutService.createOrder({
        customer_profile_id: "customer-1",
        actor_profile_id: "customer-1",
        business: businessWithModes({
          delivery: false,
          takeout: true,
          dineIn: false,
        }),
        cart: cart as never,
        fulfillment_mode: "delivery",
        payment_method: "pix",
        delivery_snapshot: deliverySnapshot,
      }),
    ).rejects.toThrow("não está aceitando pedidos para entrega");

    expect(mockedDeliveryAreaService.checkEligibility).not.toHaveBeenCalled();
    expect(mockedAdapter.toCreateOrderInput).not.toHaveBeenCalled();
    expect(mockedOrderDeliverySSOTService.createOrder).not.toHaveBeenCalled();
  });

  it("modo do carrinho desabilitado tambem rejeita sem modo explicito", async () => {
    await expect(
      GastronomyCheckoutService.createOrder({
        customer_profile_id: "customer-1",
        actor_profile_id: "customer-1",
        business: businessWithModes({
          delivery: false,
          takeout: true,
          dineIn: false,
        }),
        cart: cart as never,
        payment_method: "pix",
        delivery_snapshot: deliverySnapshot,
      }),
    ).rejects.toThrow("não está aceitando pedidos para entrega");

    expect(mockedAdapter.toCreateOrderInput).not.toHaveBeenCalled();
  });

  it("loja sem nenhum modo nao cria pedido", async () => {
    await expect(
      GastronomyCheckoutService.createOrder({
        customer_profile_id: "customer-1",
        actor_profile_id: "customer-1",
        business: businessWithModes({
          delivery: false,
          takeout: false,
          dineIn: false,
        }),
        cart: { ...cart, fulfillment_mode: "takeout", delivery_fee: 0, total: 50 } as never,
        fulfillment_mode: "takeout",
        payment_method: "pix",
      }),
    ).rejects.toThrow("não está aceitando pedidos no momento");

    expect(mockedAdapter.toCreateOrderInput).not.toHaveBeenCalled();
    expect(mockedOrderDeliverySSOTService.createOrder).not.toHaveBeenCalled();
  });

  it("modo habilitado segue criando o pedido", async () => {
    const result = await GastronomyCheckoutService.createOrder({
      customer_profile_id: "customer-1",
      actor_profile_id: "customer-1",
      business: businessWithModes({
        delivery: true,
        takeout: true,
        dineIn: false,
      }),
      cart: cart as never,
      fulfillment_mode: "delivery",
      payment_method: "pix",
      delivery_snapshot: deliverySnapshot,
    });

    expect(mockedAdapter.toCreateOrderInput).toHaveBeenCalledWith(
      expect.objectContaining({ fulfillment_mode: "delivery" }),
    );
    expect(result).toEqual({ id: "order-1" });
  });
});
