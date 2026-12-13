import { beforeEach, describe, expect, it, vi } from "vitest";

const getByRideId = vi.fn();
const getOrderById = vi.fn();
const updateOrderSourceMetadata = vi.fn();

vi.mock("@/core/mobility/delivery/services/OrderDeliveryLinkReadService", () => ({
  OrderDeliveryLinkReadService: {
    getByRideId: (...args: unknown[]) => getByRideId(...args),
    getLatestByOrderId: vi.fn(),
    getLatestPricingByOrderId: vi.fn(),
    getOrderIdByRideId: vi.fn(),
  },
}));

vi.mock("@/core/mobility/delivery/services/OrderDeliverySSOTService", () => ({
  OrderDeliverySSOTService: {
    getOrderById: (...args: unknown[]) => getOrderById(...args),
    transitionLogisticsStatus: vi.fn(async () => ({ success: true })),
    markPickedUp: vi.fn(async () => ({ success: true })),
    markDelivered: vi.fn(async () => ({ success: true })),
    cancelOrder: vi.fn(async () => ({ success: true })),
    failOrder: vi.fn(async () => ({ success: true })),
    updateOrderSourceMetadata: (...args: unknown[]) =>
      updateOrderSourceMetadata(...args),
  },
}));

import { OrderDeliveryLinkService } from "@/core/mobility/delivery/services/OrderDeliveryLinkService";

const ride = (over: Record<string, unknown> = {}) => ({
  id: "ride1",
  status: "in_delivery",
  ride_mode: "motoboy",
  source_type: "gastronomy",
  source_id: "order1",
  passenger_profile_id: "pass1",
  driver_profile_id: "drv1",
  proof_of_delivery: null,
  final_price: null,
  suggested_price: null,
  ...over,
});

const order = (metadata: Record<string, unknown> = {}) => ({
  success: true,
  data: {
    logistics_status: "picked_up",
    source_context: { source_type: "gastronomy", source_metadata: metadata },
    financial_breakdown: {
      items_total: 100,
      delivery_fee: 10,
      order_total: 110,
    },
  },
});

const lastPatch = () =>
  updateOrderSourceMetadata.mock.calls.at(-1)?.[0]?.metadata_patch;

describe("finalizacao financeira do sync ride->pedido (mobilidade-entregas onda24)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateOrderSourceMetadata.mockResolvedValue({ success: true });
  });

  it("preco final negativo nao vira custo: cai pro preco sugerido provado", async () => {
    getByRideId.mockResolvedValue(ride({ final_price: -50, suggested_price: 30 }));
    getOrderById.mockResolvedValue(order());

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "delivered",
    });

    expect(ok).toBe(true);
    const patch = lastPatch();
    expect(patch.delivery_pricing.courier_cost).toBe(30);
    // margem calculada so de valores provados: taxa 10 - custo 30 = -20
    // (prejuizo real), nunca 10 - (-50) = 60.
    expect(patch.delivery_pricing.margin).toBe(-20);
  });

  it("sem preco de corrida provado, nenhum snapshot nasce", async () => {
    getByRideId.mockResolvedValue(
      ride({ final_price: -50, suggested_price: Number.NaN }),
    );
    getOrderById.mockResolvedValue(order());

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "delivered",
    });

    expect(ok).toBe(true);
    expect(updateOrderSourceMetadata).not.toHaveBeenCalled();
  });

  it("taxa gravada suja (negativa) cai pro breakdown provado do SSOT", async () => {
    getByRideId.mockResolvedValue(ride({ final_price: 8 }));
    getOrderById.mockResolvedValue(
      order({
        delivery_pricing: {
          items_subtotal: 100,
          fee_charged_to_customer: -10,
          order_total: 110,
          courier_cost: null,
          margin: null,
          currency: "BRL",
        },
      }),
    );

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "delivered",
    });

    expect(ok).toBe(true);
    const patch = lastPatch();
    expect(patch.delivery_fee_customer).toBe(10);
    expect(patch.delivery_pricing.fee_charged_to_customer).toBe(10);
    expect(patch.delivery_pricing.margin).toBe(2);
  });

  it("subtotal gravado NaN nao quebra a finalizacao: cai pro breakdown", async () => {
    getByRideId.mockResolvedValue(ride({ final_price: 8 }));
    getOrderById.mockResolvedValue(
      order({
        delivery_pricing: {
          items_subtotal: Number.NaN,
          fee_charged_to_customer: 12,
          order_total: Number.NaN,
          courier_cost: null,
          margin: null,
          currency: "BRL",
        },
      }),
    );

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "delivered",
    });

    expect(ok).toBe(true);
    const patch = lastPatch();
    expect(patch.delivery_pricing.items_subtotal).toBe(100);
    expect(patch.delivery_pricing.order_total).toBe(110);
    expect(patch.delivery_pricing.fee_charged_to_customer).toBe(12);
  });

  it("caminho valido intacto: snapshot gravado vale pelos valores provados", async () => {
    getByRideId.mockResolvedValue(ride({ final_price: 30 }));
    getOrderById.mockResolvedValue(
      order({
        delivery_pricing: {
          items_subtotal: 100,
          fee_charged_to_customer: 12,
          order_total: 112,
          courier_cost: null,
          margin: null,
          currency: "BRL",
        },
      }),
    );

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "delivered",
    });

    expect(ok).toBe(true);
    const patch = lastPatch();
    expect(patch.delivery_pricing.items_subtotal).toBe(100);
    expect(patch.delivery_pricing.fee_charged_to_customer).toBe(12);
    expect(patch.delivery_pricing.order_total).toBe(112);
    expect(patch.delivery_pricing.courier_cost).toBe(30);
    // margem negativa finita e prejuizo real (taxa < custo): preservada.
    expect(patch.delivery_pricing.margin).toBe(-18);
    expect(patch.delivery_pricing.finalized_at).toBeTypeOf("string");
    expect(patch.delivery_fee_customer).toBe(12);
  });
});
