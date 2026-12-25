import { describe, expect, it } from "vitest";

import { buildCustomerOrderHistory } from "./customerOrderHistory";
import type { Order } from "@/modules/business/gastronomy/services/OrderService";

type HistoryOrder = Pick<
  Order,
  "customer_id" | "customer_name" | "customer_phone" | "status" | "total" | "created_at"
>;

function order(overrides: Partial<HistoryOrder>): HistoryOrder {
  return {
    customer_id: "cust-1",
    customer_name: "Maria",
    customer_phone: "71999990000",
    status: "delivered",
    total: 50,
    created_at: "2026-12-01T12:00:00.000Z",
    ...overrides,
  };
}

describe("buildCustomerOrderHistory (onda 295A)", () => {
  it("pedido cancelado conta como pedido, nunca como valor gasto", () => {
    const rows = buildCustomerOrderHistory([
      order({ total: 50 }),
      order({ status: "cancelled", total: 80, created_at: "2026-12-02T12:00:00.000Z" }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].totalOrders).toBe(2);
    expect(rows[0].totalSpent).toBe(50);
  });

  it("clientes distintos sem telefone não são fundidos pelo nome", () => {
    const rows = buildCustomerOrderHistory([
      order({ customer_id: "cust-1", customer_phone: "", total: 30 }),
      order({ customer_id: "cust-2", customer_phone: "", total: 70 }),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.totalSpent).sort()).toEqual([30, 70]);
  });

  it("mesmo cliente com snapshot de nome/telefone novo não é separado", () => {
    const rows = buildCustomerOrderHistory([
      order({ customer_name: "Maria", customer_phone: "71111111111" }),
      order({
        customer_name: "Maria Silva",
        customer_phone: "71222222222",
        created_at: "2026-12-03T12:00:00.000Z",
      }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].totalOrders).toBe(2);
    // Exibe o snapshot mais recente, não o primeiro visto.
    expect(rows[0].name).toBe("Maria Silva");
    expect(rows[0].phone).toBe("71222222222");
    expect(rows[0].lastOrderAt).toBe("2026-12-03T12:00:00.000Z");
  });

  it("pedido sem customer_id usa nome+telefone como reserva", () => {
    const rows = buildCustomerOrderHistory([
      order({ customer_id: null }),
      order({ customer_id: null, total: 20 }),
      order({ customer_id: null, customer_name: "João", total: 10 }),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0].totalOrders).toBe(2);
    expect(rows[0].totalSpent).toBe(70);
  });
});
