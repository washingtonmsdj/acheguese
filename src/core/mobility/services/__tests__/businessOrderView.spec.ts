import { describe, expect, it } from "vitest";

import {
  filterBusinessOrders,
  resolveBusinessOrderListItem,
} from "@/core/mobility/delivery/services/businessOrderView";
import type { OrderRecord } from "@/core/mobility/delivery/order/types";

const order = (over: Partial<OrderRecord> = {}): OrderRecord =>
  ({
    id: "order-1042abcdef",
    customer_profile_id: "customer-1",
    merchant_profile_id: "biz-1",
    source_context: { source_type: "business", source_id: "biz-1" },
    payment_mode: "online",
    delivery_mode: "delivery",
    logistics_status: "picked_up",
    financial_status: "paid",
    financial_breakdown: {
      items_total: 50,
      delivery_fee: 10,
      discount_total: 0,
      order_total: 60,
    },
    settlement_context: {},
    items: [{ id: "i1" }, { id: "i2" }],
    created_at: "2026-12-12T10:00:00.000Z",
    updated_at: "2026-12-12T10:00:00.000Z",
    ...over,
  }) as unknown as OrderRecord;

describe("businessOrderView (onda entregas-4)", () => {
  it("monta item com rotulos PT, total e contagem de itens", () => {
    const item = resolveBusinessOrderListItem(order());
    expect(item.shortId).toBe("order-10");
    expect(item.logisticsLabel).toBe("Coletado pelo motoboy");
    expect(item.financialLabel).toBe("Pago");
    expect(item.total).toBe(60);
    expect(item.itemCount).toBe(2);
    expect(item.isOpen).toBe(true);
    expect(item.isDelivered).toBe(false);
  });

  it("total sujo (negativo/NaN) vira ausencia, nunca valor exibido", () => {
    const negative = resolveBusinessOrderListItem(
      order({
        financial_breakdown: {
          items_total: 0,
          delivery_fee: 0,
          discount_total: 0,
          order_total: -5,
        },
      }),
    );
    expect(negative.total).toBeNull();

    const nan = resolveBusinessOrderListItem(
      order({
        financial_breakdown: {
          items_total: 0,
          delivery_fee: 0,
          discount_total: 0,
          order_total: Number.NaN,
        },
      }),
    );
    expect(nan.total).toBeNull();
  });

  it("entregue/cancelado/falhou sao concluidos; resto aberto", () => {
    const items = [
      resolveBusinessOrderListItem(order({ id: "a", logistics_status: "delivered" })),
      resolveBusinessOrderListItem(order({ id: "b", logistics_status: "canceled" })),
      resolveBusinessOrderListItem(order({ id: "c", logistics_status: "failed" })),
      resolveBusinessOrderListItem(order({ id: "d", logistics_status: "pending" })),
    ];
    expect(filterBusinessOrders(items, "done").map((i) => i.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
    expect(filterBusinessOrders(items, "open").map((i) => i.id)).toEqual(["d"]);
    expect(filterBusinessOrders(items, "all")).toHaveLength(4);
    expect(items[0].isDelivered).toBe(true);
  });
});
