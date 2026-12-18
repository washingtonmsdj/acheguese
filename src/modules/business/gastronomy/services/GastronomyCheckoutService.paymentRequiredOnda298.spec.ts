import { beforeEach, describe, expect, it, vi } from "vitest";
import { GastronomyCheckoutService } from "./GastronomyCheckoutService";
import { DeliveryAreaService } from "@/core/business/services/GastronomyDeliveryAreaService";
import { GastronomyOrderOriginAdapter } from "@/core/mobility/delivery/order/adapters/GastronomyOrderOriginAdapter";
import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";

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

const business = {
  business_data_id: "business-1",
  name: "Pizzaria Teste",
  gastronomy_profile: {
    delivery_enabled: true,
    takeout_enabled: true,
    dine_in_enabled: false,
    metadata: { accepted_payment_methods: ["pix"] },
  },
} as never;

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
} as never;

describe("GastronomyCheckoutService pagamento obrigatorio onda298", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([undefined, "", "   "])(
    "rejeita payment_method ausente/vazio (%j) sem criar pedido",
    async (paymentMethod) => {
      await expect(
        GastronomyCheckoutService.createOrder({
          customer_profile_id: "customer-1",
          actor_profile_id: "customer-1",
          business,
          cart,
          fulfillment_mode: "takeout",
          payment_method: paymentMethod,
        }),
      ).rejects.toThrow("Selecione uma forma de pagamento aceita");

      expect(DeliveryAreaService.checkEligibility).not.toHaveBeenCalled();
      expect(GastronomyOrderOriginAdapter.toCreateOrderInput).not.toHaveBeenCalled();
      expect(OrderDeliverySSOTService.createOrder).not.toHaveBeenCalled();
    },
  );
});
