import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  isOrderTrackingRealtimeMatch,
  resolveOrderDeliveryTrackingView,
  ORDER_DELIVERY_TRACKING_UNKNOWN_STATUS_LABEL,
} from "@/core/mobility/delivery/services/orderDeliveryTrackingView";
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

describe("tracking de pedido da empresa: match realtime (onda entregas-3)", () => {
  it("business e gastronomy do proprio pedido casam", () => {
    expect(
      isOrderTrackingRealtimeMatch(
        { new: { source_id: ORDER_ID, source_type: "business" } },
        ORDER_ID,
      ),
    ).toBe(true);
    expect(
      isOrderTrackingRealtimeMatch(
        { old: { source_id: ORDER_ID, source_type: "gastronomy" } },
        ORDER_ID,
      ),
    ).toBe(true);
  });

  it("outra origem, outro pedido ou linha suja nao casam (fail-closed)", () => {
    expect(
      isOrderTrackingRealtimeMatch(
        { new: { source_id: ORDER_ID, source_type: "passenger" } },
        ORDER_ID,
      ),
    ).toBe(false);
    expect(
      isOrderTrackingRealtimeMatch(
        { new: { source_id: "order-outro", source_type: "business" } },
        ORDER_ID,
      ),
    ).toBe(false);
    // id casa num lado mas o tipo so aparece no outro: nao mistura linhas
    expect(
      isOrderTrackingRealtimeMatch(
        {
          new: { source_id: ORDER_ID, source_type: "service" },
          old: { source_id: "order-outro", source_type: "business" },
        },
        ORDER_ID,
      ),
    ).toBe(false);
    expect(isOrderTrackingRealtimeMatch(null, ORDER_ID)).toBe(false);
    expect(isOrderTrackingRealtimeMatch({ new: null, old: null }, ORDER_ID)).toBe(false);
    expect(
      isOrderTrackingRealtimeMatch(
        { new: { source_id: ORDER_ID, source_type: "business" } },
        "",
      ),
    ).toBe(false);
  });

  it("fiacao: useOrderTracking usa o match compartilhado, sem filtro so-gastronomia", () => {
    const hook = readFileSync(
      "src/modules/business/gastronomy/hooks/useOrderTracking.ts",
      "utf8",
    );
    expect(hook).toContain("isOrderTrackingRealtimeMatch(payload, orderId)");
    expect(hook).not.toContain('=== "gastronomy"');
  });
});

describe("tracking de pedido da empresa: view model honesto", () => {
  it("entrega em curso monta rotulo, motoboy, rota e preco final", () => {
    const view = resolveOrderDeliveryTrackingView(ride());
    expect(view?.statusLabel).toBe("Entrega a caminho");
    expect(view?.statusKnown).toBe(true);
    expect(view?.isActive).toBe(true);
    expect(view?.hasDriver).toBe(true);
    expect(view?.origin).toBe("Loja da empresa");
    expect(view?.destination).toBe("Rua do cliente, 120");
    expect(view?.price).toBe(12.5);
    expect(view?.hasProofOfDelivery).toBe(false);
  });

  it("status fora do contrato nao ganha rotulo inventado", () => {
    const view = resolveOrderDeliveryTrackingView(ride({ status: "em_analise" }));
    expect(view?.statusLabel).toBe(ORDER_DELIVERY_TRACKING_UNKNOWN_STATUS_LABEL);
    expect(view?.statusKnown).toBe(false);
    expect(view?.isActive).toBe(false);
  });

  it("preco sujo vira ausencia; sugerido valido e o fallback", () => {
    expect(
      resolveOrderDeliveryTrackingView(ride({ final_price: -5, suggested_price: 9 }))?.price,
    ).toBe(9);
    expect(
      resolveOrderDeliveryTrackingView(
        ride({ final_price: Number.NaN, suggested_price: -1 }),
      )?.price,
    ).toBeNull();
  });

  it("sem entrega vinculada, sem motoboy e com comprovante", () => {
    expect(resolveOrderDeliveryTrackingView(null)).toBeNull();
    const view = resolveOrderDeliveryTrackingView(
      ride({
        status: "delivered",
        driver_profile_id: null,
        proof_of_delivery: { photo_url: "x" } as never,
      }),
    );
    // delivered nao e estado final da maquina (vai a completed),
    // mas a tela trata como entregue; completed sim e fechado.
    expect(view?.isDelivered).toBe(true);
    expect(view?.isClosed).toBe(false);
    expect(
      resolveOrderDeliveryTrackingView(ride({ status: "completed" }))?.isClosed,
    ).toBe(true);
    expect(view?.hasDriver).toBe(false);
    expect(view?.hasProofOfDelivery).toBe(true);
  });
});
