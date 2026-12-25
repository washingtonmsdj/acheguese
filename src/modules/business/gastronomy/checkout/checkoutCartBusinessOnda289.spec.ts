import { beforeEach, describe, expect, it, vi } from "vitest";
import { assertCheckoutCartBelongsToBusiness } from "./checkoutRules";
import { GastronomyCheckoutService } from "../services/GastronomyCheckoutService";
import { DeliveryAreaService } from "@/core/business/services/GastronomyDeliveryAreaService";
import { GastronomyOrderOriginAdapter } from "@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter";
import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";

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

vi.mock("@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter", () => ({
  GastronomyOrderOriginAdapter: { toCreateOrderInput: vi.fn() },
}));

vi.mock("@/core/mobility/delivery/services/OrderDeliverySSOTService", () => ({
  OrderDeliverySSOTService: { createOrder: vi.fn() },
}));

const mockedEligibility = vi.mocked(DeliveryAreaService.checkEligibility);
const mockedAdapter = vi.mocked(GastronomyOrderOriginAdapter.toCreateOrderInput);
const mockedCreateOrder = vi.mocked(OrderDeliverySSOTService.createOrder);

const business = {
  business_data_id: "business-1",
  profile_id: "merchant-profile-1",
  name: "Pizzaria Teste",
  gastronomy_profile: {
    cuisine_type: "pizza",
    delivery_enabled: true,
    takeout_enabled: true,
    dine_in_enabled: false,
    minimum_order: null,
  },
} as const;

const cart = {
  business_id: "business-1",
  fulfillment_mode: "takeout",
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
  delivery_fee: 0,
  total: 50,
} as const;

describe("assertCheckoutCartBelongsToBusiness (onda 289A)", () => {
  it("libera carrinho da mesma loja", () => {
    expect(() =>
      assertCheckoutCartBelongsToBusiness(cart as never, business as never),
    ).not.toThrow();
  });

  it("bloqueia carrinho residual de outra loja", () => {
    expect(() =>
      assertCheckoutCartBelongsToBusiness(
        { ...cart, business_id: "business-2" } as never,
        business as never,
      ),
    ).toThrow("pertence a outro estabelecimento");
  });

  it("id branco/ausente de qualquer lado e fail-closed, mesmo se os dois forem vazios", () => {
    expect(() =>
      assertCheckoutCartBelongsToBusiness(
        { ...cart, business_id: "  " } as never,
        business as never,
      ),
    ).toThrow("pertence a outro estabelecimento");
    expect(() =>
      assertCheckoutCartBelongsToBusiness(
        { ...cart, business_id: "" } as never,
        { ...business, business_data_id: "" } as never,
      ),
    ).toThrow("pertence a outro estabelecimento");
  });
});

describe("GastronomyCheckoutService vinculo carrinho-loja (onda 289A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedAdapter.mockReturnValue({ id: "draft" } as never);
    mockedCreateOrder.mockResolvedValue({
      success: true,
      data: { id: "order-1" },
      error: null,
    } as never);
  });

  it("carrinho de outra loja nao valida area, nao adapta e nao cria pedido", async () => {
    await expect(
      GastronomyCheckoutService.createOrder({
        customer_profile_id: "customer-1",
        actor_profile_id: "customer-1",
        business: business as never,
        cart: { ...cart, business_id: "business-2" } as never,
        payment_method: "pix",
      }),
    ).rejects.toThrow("pertence a outro estabelecimento");

    expect(mockedEligibility).not.toHaveBeenCalled();
    expect(mockedAdapter).not.toHaveBeenCalled();
    expect(mockedCreateOrder).not.toHaveBeenCalled();
  });

  it("carrinho da mesma loja segue criando o pedido", async () => {
    const result = await GastronomyCheckoutService.createOrder({
      customer_profile_id: "customer-1",
      actor_profile_id: "customer-1",
      business: business as never,
      cart: cart as never,
      payment_method: "pix",
    });

    expect(mockedCreateOrder).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ id: "order-1" });
  });
});
