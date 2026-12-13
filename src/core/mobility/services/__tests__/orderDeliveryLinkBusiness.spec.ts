import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  isOrderDeliveryLinkSourceType,
  ORDER_DELIVERY_LINK_SOURCE_TYPES,
} from "@/core/mobility/delivery/services/orderDeliveryLinkSource";

const getByRideId = vi.fn();
const getOrderById = vi.fn();
const transitionLogisticsStatus = vi.fn();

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
    transitionLogisticsStatus: (...args: unknown[]) =>
      transitionLogisticsStatus(...args),
    markPickedUp: vi.fn(async () => ({ success: true })),
    markDelivered: vi.fn(async () => ({ success: true })),
    cancelOrder: vi.fn(async () => ({ success: true })),
    failOrder: vi.fn(async () => ({ success: true })),
    updateOrderSourceMetadata: vi.fn(async () => ({ success: true })),
  },
}));

import { OrderDeliveryLinkService } from "@/core/mobility/delivery/services/OrderDeliveryLinkService";

const ride = (over: Record<string, unknown> = {}) => ({
  id: "ride1",
  status: "requested",
  ride_mode: "motoboy",
  source_type: "business",
  source_id: "order1",
  passenger_profile_id: "pass1",
  driver_profile_id: "drv1",
  proof_of_delivery: null,
  final_price: null,
  suggested_price: null,
  ...over,
});

const order = (over: Record<string, unknown> = {}) => ({
  success: true,
  data: {
    logistics_status: "pending",
    source_context: { source_type: "business", source_metadata: {} },
    financial_breakdown: {
      items_total: 100,
      delivery_fee: 10,
      order_total: 110,
    },
    ...over,
  },
});

describe("vinculo pedido<->entrega da empresa (mobilidade-entregas onda2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transitionLogisticsStatus.mockResolvedValue({ success: true });
  });

  it("helper: so gastronomia e empresa vinculam pedido", () => {
    expect(ORDER_DELIVERY_LINK_SOURCE_TYPES).toEqual(["gastronomy", "business"]);
    expect(isOrderDeliveryLinkSourceType("business")).toBe(true);
    expect(isOrderDeliveryLinkSourceType("gastronomy")).toBe(true);
    expect(isOrderDeliveryLinkSourceType("passenger")).toBe(false);
    expect(isOrderDeliveryLinkSourceType("service")).toBe(false);
    expect(isOrderDeliveryLinkSourceType(null)).toBe(false);
    expect(isOrderDeliveryLinkSourceType("inventado")).toBe(false);
  });

  it("sync: entrega de pedido de empresa sincroniza o pedido", async () => {
    getByRideId.mockResolvedValue(ride());
    getOrderById.mockResolvedValue(order());

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "driver_accepted",
    });

    expect(ok).toBe(true);
    expect(getOrderById).toHaveBeenCalledWith("order1");
    expect(transitionLogisticsStatus).toHaveBeenCalledTimes(1);
    expect(transitionLogisticsStatus.mock.calls[0][0]).toMatchObject({
      order_id: "order1",
      to_status: "accepted",
    });
  });

  it("sync: entrega avulsa da empresa (source_id = empresa) nao sincroniza nem quebra", async () => {
    getByRideId.mockResolvedValue(ride({ source_id: "biz1" }));
    getOrderById.mockResolvedValue({ success: false, error: "not found" });

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "driver_accepted",
    });

    expect(ok).toBe(false);
    expect(transitionLogisticsStatus).not.toHaveBeenCalled();
  });

  it("sync: pedido com origem divergente da entrega e recusado", async () => {
    getByRideId.mockResolvedValue(ride());
    getOrderById.mockResolvedValue(
      order({
        source_context: { source_type: "gastronomy", source_metadata: {} },
      }),
    );

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "driver_accepted",
    });

    expect(ok).toBe(false);
    expect(transitionLogisticsStatus).not.toHaveBeenCalled();
  });

  it("sync: origem fora do vinculo (passenger/service) nem consulta pedido", async () => {
    getByRideId.mockResolvedValue(ride({ source_type: "passenger" }));

    const ok = await OrderDeliveryLinkService.syncRideStatusToOrder({
      rideId: "ride1",
      rideStatus: "driver_accepted",
    });

    expect(ok).toBe(false);
    expect(getOrderById).not.toHaveBeenCalled();
  });

  it("fiacao: leitura do vinculo cobre empresa e broker valida o pedido da empresa", () => {
    const readService = readFileSync(
      "src/core/mobility/delivery/services/OrderDeliveryLinkReadService.ts",
      "utf8",
    );
    expect(readService).toContain(
      '.in("source_type", [...ORDER_DELIVERY_LINK_SOURCE_TYPES])',
    );
    expect(readService).not.toContain('.eq("source_type", "gastronomy")');

    const broker = readFileSync(
      "supabase/functions/_shared/mobilityCreationAuthorization.ts",
      "utf8",
    );
    expect(broker).toContain("requireBusinessOrderSourceBinding");
    expect(broker).toContain("requireGastronomyOrderSourceBinding");
    expect(broker).toContain("order.source_type !== sourceType");
    expect(broker).toContain(
      "order does not belong to the authorized business",
    );

    const createRpc = readFileSync(
      "supabase/functions/mobility-create-rpc/index.ts",
      "utf8",
    );
    expect(createRpc).toContain("requireBusinessOrderSourceBinding");
    expect(createRpc).toContain('sourceType === "business"');
  });
});
