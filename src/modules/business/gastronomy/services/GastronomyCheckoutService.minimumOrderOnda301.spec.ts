import { beforeEach, describe, expect, it, vi } from "vitest";
import { GastronomyCheckoutService } from "./GastronomyCheckoutService";
import { DeliveryAreaService } from "@/core/business/services/GastronomyDeliveryAreaService";
import { GastronomyOrderOriginAdapter } from "@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter";
import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";

// Recheck fresco (278/281/280): item disponivel pelo preco do snapshot,
// categoria ativa e negocio ativo sem horario provado.
vi.mock("@/core/business/services/menu.queries", () => ({
  getMenuItem: vi.fn(async () => ({
    id: "item-1",
    name: "Pizza",
    base_price: 18,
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

const mockedEligibility = vi.mocked(DeliveryAreaService.checkEligibility);
const mockedAdapter = vi.mocked(GastronomyOrderOriginAdapter.toCreateOrderInput);
const mockedCreate = vi.mocked(OrderDeliverySSOTService.createOrder);

function business(minimumOrder: number | null | undefined) {
  return {
    business_data_id: "business-1",
    profile_id: "merchant-profile-1",
    name: "Pizzaria Teste",
    gastronomy_profile: {
      cuisine_type: "pizza",
      delivery_enabled: true,
      takeout_enabled: true,
      dine_in_enabled: false,
      minimum_order: minimumOrder,
    },
  } as never;
}

function cart(subtotal: number, deliveryFee = 0) {
  return {
    business_id: "business-1",
    fulfillment_mode: deliveryFee > 0 ? "delivery" : "takeout",
    items: [
      {
        item_id: "item-1",
        name: "Pizza",
        base_price: subtotal,
        quantity: 1,
        addons: [],
        subtotal,
      },
    ],
    subtotal,
    delivery_fee: deliveryFee,
    total: subtotal + deliveryFee,
  } as never;
}

const deliverySnapshot = {
  postal_code: "40000-000",
  street: "Rua A",
  number: "123",
  neighborhood: "Centro",
  city: "Salvador",
  state: "BA",
};

describe("GastronomyCheckoutService pedido minimo no SSOT (onda 301A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedEligibility.mockResolvedValue({
      data: { is_eligible: true, area: null, message: null },
      error: null,
    } as never);
    mockedAdapter.mockReturnValue({ id: "draft" } as never);
    mockedCreate.mockResolvedValue({
      success: true,
      data: { id: "order-1" },
      error: null,
    } as never);
  });

  it("retirada abaixo do minimo da loja nao cria pedido", async () => {
    await expect(
      GastronomyCheckoutService.createOrder({
        customer_profile_id: "customer-1",
        actor_profile_id: "customer-1",
        business: business(30),
        cart: cart(18),
        fulfillment_mode: "takeout",
        payment_method: "pix",
      }),
    ).rejects.toThrow(/pedido m[ií]nimo/i);

    expect(mockedAdapter).not.toHaveBeenCalled();
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("taxa de entrega nao conta para o minimo (base = subtotal, igual a UI)", async () => {
    await expect(
      GastronomyCheckoutService.createOrder({
        customer_profile_id: "customer-1",
        actor_profile_id: "customer-1",
        business: business(30),
        cart: cart(18, 20),
        fulfillment_mode: "delivery",
        payment_method: "pix",
        delivery_snapshot: deliverySnapshot,
      }),
    ).rejects.toThrow(/pedido m[ií]nimo/i);

    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it.each([Number.NaN, -10, 10.999, Number.POSITIVE_INFINITY])(
    "minimo corrompido (%s) e fail-closed, nao some em silencio",
    async (minimumOrder) => {
      await expect(
        GastronomyCheckoutService.createOrder({
          customer_profile_id: "customer-1",
          actor_profile_id: "customer-1",
          business: business(minimumOrder),
          cart: cart(50),
          fulfillment_mode: "takeout",
          payment_method: "pix",
        }),
      ).rejects.toThrow(/pedido m[ií]nimo/i);

      expect(mockedCreate).not.toHaveBeenCalled();
    },
  );

  it.each([null, undefined, 0, 18])(
    "sem minimo configurado ou subtotal igual ao minimo (%s) cria o pedido",
    async (minimumOrder) => {
      const order = await GastronomyCheckoutService.createOrder({
        customer_profile_id: "customer-1",
        actor_profile_id: "customer-1",
        business: business(minimumOrder),
        cart: cart(18),
        fulfillment_mode: "takeout",
        payment_method: "pix",
      });

      expect(order.id).toBe("order-1");
      expect(mockedCreate).toHaveBeenCalledTimes(1);
    },
  );
});
