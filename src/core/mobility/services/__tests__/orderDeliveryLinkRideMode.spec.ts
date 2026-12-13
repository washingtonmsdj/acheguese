import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveOrderDeliveryTrackingView } from "@/core/mobility/delivery/services/orderDeliveryTrackingView";
import type { OrderDeliveryLinkRide } from "@/core/mobility/delivery/services/OrderDeliveryLinkReadService";

const ORDER_ID = "order-1042";

const ride = (over: Partial<OrderDeliveryLinkRide> = {}): OrderDeliveryLinkRide =>
  ({
    id: "ride-1",
    status: "in_delivery",
    ride_mode: "motoboy",
    driver_profile_id: "driver-1",
    origin: "Loja da empresa",
    destination: "Rua do cliente, 120",
    origin_lat: -12.97,
    origin_lng: -38.5,
    destination_lat: -12.98,
    destination_lng: -38.51,
    proof_of_delivery: null,
    final_price: 12.5,
    suggested_price: 10,
    created_at: "2026-12-12T10:00:00.000Z",
    ...over,
  }) as OrderDeliveryLinkRide;

describe("vinculo pedido<->entrega: metade motoboy do contrato (onda entregas-10)", () => {
  it("corrida de passageiro com origem do vinculo NAO vira a entrega do pedido na tela", () => {
    expect(
      resolveOrderDeliveryTrackingView(ride({ ride_mode: "ride" as never })),
    ).toBeNull();
  });

  it("modo ausente ou sujo tambem nao vira entrega (fail-closed)", () => {
    expect(
      resolveOrderDeliveryTrackingView(ride({ ride_mode: undefined as never })),
    ).toBeNull();
    expect(
      resolveOrderDeliveryTrackingView(ride({ ride_mode: "MOTOBOY" as never })),
    ).toBeNull();
    expect(
      resolveOrderDeliveryTrackingView(ride({ ride_mode: "" as never })),
    ).toBeNull();
  });

  it("entrega motoboy do pedido segue rendendo a visao de tracking", () => {
    const view = resolveOrderDeliveryTrackingView(ride());
    expect(view).not.toBeNull();
    expect(view?.status).toBe("in_delivery");
    expect(view?.price).toBe(12.5);
  });
});

describe("leitura do vinculo filtra ride_mode na fronteira (onda entregas-10)", () => {
  const reader = readFileSync(
    resolve(
      process.cwd(),
      "src/core/mobility/delivery/services/OrderDeliveryLinkReadService.ts",
    ),
    "utf8",
  );

  const methodBody = (startMarker: string, endMarker: string): string => {
    const start = reader.indexOf(startMarker);
    const end = reader.indexOf(endMarker, start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    return reader.slice(start, end);
  };

  it("getLatestByOrderId so aceita entrega motoboy da origem do vinculo", () => {
    const body = methodBody(
      "static async getLatestByOrderId(",
      "static async getLatestPricingByOrderId(",
    );
    expect(body).toContain('.in("source_type"');
    expect(body).toContain('.eq("ride_mode", "motoboy")');
  });

  it("getLatestPricingByOrderId idem (preco de corrida comum nao vira preco da entrega)", () => {
    const body = methodBody(
      "static async getLatestPricingByOrderId(",
      "static async getByRideId(",
    );
    expect(body).toContain('.in("source_type"');
    expect(body).toContain('.eq("ride_mode", "motoboy")');
  });
});
