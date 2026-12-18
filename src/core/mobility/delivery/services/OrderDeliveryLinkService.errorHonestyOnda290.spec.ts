import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrderDeliveryLinkReadService } from "./OrderDeliveryLinkReadService";
import { OrderDeliveryLinkService } from "./OrderDeliveryLinkService";

vi.mock("./OrderDeliveryLinkReadService", () => ({
  OrderDeliveryLinkReadService: {
    getLatestByOrderId: vi.fn(),
    getOrderIdByRideId: vi.fn(),
    getByRideId: vi.fn(),
  },
}));

const read = vi.mocked(OrderDeliveryLinkReadService);

/**
 * Onda 290A — erro != vazio no tracking do pedido.
 * null = sem entrega vinculada (provado); falha de leitura propaga
 * para useOrderTracking/useBusinessOrderDeliveryTracking exporem
 * error/isError em vez de a tela afirmar "entrega manual".
 */
describe("OrderDeliveryLinkService erro != vazio (onda 290A)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("propaga falha de leitura do snapshot em vez de devolver null", async () => {
    read.getLatestByOrderId.mockRejectedValue(new Error("rls denied"));
    await expect(
      OrderDeliveryLinkService.getTrackingSnapshotByOrderId("order-1"),
    ).rejects.toThrow("rls denied");
  });

  it("null continua significando sem entrega vinculada", async () => {
    read.getLatestByOrderId.mockResolvedValue(null);
    await expect(
      OrderDeliveryLinkService.getTrackingSnapshotByOrderId("order-1"),
    ).resolves.toBeNull();
  });

  it("hasActiveDelivery nao afirma inativo numa falha de leitura", async () => {
    read.getLatestByOrderId.mockRejectedValue(new Error("network"));
    await expect(OrderDeliveryLinkService.hasActiveDelivery("order-1")).rejects.toThrow(
      "network",
    );
  });

  it("propaga falha ao resolver order por ride_request", async () => {
    read.getOrderIdByRideId.mockRejectedValue(new Error("network"));
    await expect(
      OrderDeliveryLinkService.getOrderByRideRequestId("ride-1"),
    ).rejects.toThrow("network");
    read.getOrderIdByRideId.mockResolvedValue(null);
    await expect(
      OrderDeliveryLinkService.getOrderByRideRequestId("ride-1"),
    ).resolves.toBeNull();
  });
});
