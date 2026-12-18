import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { OrderDeliverySSOTService } from "./OrderDeliverySSOTService";

vi.mock("@/integrations/supabase", () => ({
  supabase: { functions: { invoke: vi.fn() }, from: vi.fn() },
}));

const mockedFrom = vi.mocked(supabase.from);

// Mock fiel ao PostgREST: sem range, corta em 1000 em silencio.
const POSTGREST_CAP = 1_000;

type Row = Record<string, unknown>;

function orderRow(i: number): Row {
  return {
    id: `order-${String(i).padStart(5, "0")}`,
    customer_profile_id: "customer-1",
    merchant_profile_id: "merchant-1",
    courier_profile_id: null,
    payment_mode: "direct_to_merchant",
    delivery_mode: "merchant_own_fleet",
    logistics_status: "pending",
    financial_status: "pending_payment",
    items_total: 10,
    delivery_fee: 0,
    discount_total: 0,
    order_total: 10,
    platform_fee_amount: null,
    merchant_net_amount: null,
    courier_amount: null,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
  };
}

function itemRow(orderId: string): Row {
  return {
    id: `item-${orderId}`,
    order_id: orderId,
    name: "Item",
    quantity: 1,
    unit_price: 10,
    addons_total: 0,
    line_total: 10,
    created_at: "2026-12-01T10:00:00.000Z",
  };
}

const ranges: Array<{ table: string; from: number; to: number }> = [];
let failOnOrdersPage: number | null = null;

function mockTables(tables: Record<string, Row[]>) {
  mockedFrom.mockImplementation(((table: string) => {
    let rows = [...(tables[table] ?? [])];
    const chain: Record<string, unknown> = {};
    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn((col: string, val: unknown) => {
      rows = rows.filter((r) => r[col] === val || !(col in r));
      return chain;
    });
    chain.gte = vi.fn(() => chain);
    chain.lte = vi.fn(() => chain);
    chain.in = vi.fn((col: string, vals: unknown[]) => {
      rows = rows.filter((r) => vals.includes(r[col]));
      return chain;
    });
    chain.order = vi.fn(() => chain);
    chain.range = vi.fn((from: number, to: number) => {
      ranges.push({ table, from, to });
      if (table === "orders" && failOnOrdersPage === from) {
        return Promise.resolve({ data: null, error: new Error("boom") });
      }
      return Promise.resolve({
        data: rows.slice(from, Math.min(to + 1, from + POSTGREST_CAP)),
        error: null,
      });
    });
    // Await direto sem range = teto silencioso do PostgREST.
    chain.then = (resolve: (v: unknown) => void) =>
      resolve({ data: rows.slice(0, POSTGREST_CAP), error: null });
    return chain;
  }) as never);
}

describe("OrderDeliverySSOTService paginacao exaustiva (onda 296B)", () => {
  beforeEach(() => {
    mockedFrom.mockReset();
    ranges.length = 0;
    failOnOrdersPage = null;
  });

  it("listOrdersBySource sem limit le alem do teto de 1000, com itens", async () => {
    const orders = Array.from({ length: 2_500 }, (_, i) => orderRow(i));
    mockTables({
      orders,
      order_items: orders.map((o) => itemRow(String(o.id))),
    });

    const result = await OrderDeliverySSOTService.listOrdersBySource(
      "gastronomy" as never,
      "biz-1",
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(2_500);
    expect(result.data?.every((o) => o.items.length === 1)).toBe(true);
    expect(
      ranges.filter((r) => r.table === "orders").map((r) => r.from),
    ).toEqual([0, 1_000, 2_000]);
    // Itens em lotes de ids, nunca .in gigante de 2500.
    expect(ranges.filter((r) => r.table === "order_items").length).toBe(25);
  });

  it("limit maior que o teto e honrado por paginas; limit menor para cedo", async () => {
    const orders = Array.from({ length: 2_500 }, (_, i) => orderRow(i));
    mockTables({ orders, order_items: [] });

    const big = await OrderDeliverySSOTService.listOrdersBySource(
      "gastronomy" as never,
      "biz-1",
      { limit: 1_500 },
    );
    expect(big.success && big.data).toHaveLength(1_500);

    ranges.length = 0;
    const small = await OrderDeliverySSOTService.listOrdersBySource(
      "gastronomy" as never,
      "biz-1",
      { limit: 100 },
    );
    expect(small.success && small.data).toHaveLength(100);
    expect(ranges.filter((r) => r.table === "orders")).toEqual([
      { table: "orders", from: 0, to: 99 },
    ]);
  });

  it("limit invalido falha fechado, nunca vira sem-limite", async () => {
    mockTables({ orders: [orderRow(0)], order_items: [] });
    for (const limit of [0, -1, Number.NaN, 1.5]) {
      const result = await OrderDeliverySSOTService.listOrdersBySource(
        "gastronomy" as never,
        "biz-1",
        { limit },
      );
      expect(result.success).toBe(false);
    }
    expect(ranges).toHaveLength(0);
  });

  it("erro numa pagina posterior propaga, nunca entrega parcial como total", async () => {
    const orders = Array.from({ length: 2_500 }, (_, i) => orderRow(i));
    mockTables({ orders, order_items: [] });
    failOnOrdersPage = 1_000;

    const result = await OrderDeliverySSOTService.listOrdersBySource(
      "gastronomy" as never,
      "biz-1",
    );
    expect(result.success).toBe(false);
  });

  it("timeline e ocorrencias tambem paginam alem do teto", async () => {
    mockTables({
      order_timeline_events: Array.from({ length: 1_200 }, (_, i) => ({
        id: `ev-${i}`,
        order_id: "order-1",
        event_type: "created",
        created_at: "2026-12-01T10:00:00.000Z",
      })),
      delivery_occurrences: Array.from({ length: 1_100 }, (_, i) => ({
        id: `occ-${i}`,
        order_id: "order-1",
        description: "x",
        occurred_at: "2026-12-01T10:00:00.000Z",
        created_at: "2026-12-01T10:00:00.000Z",
      })),
    });

    const timeline = await OrderDeliverySSOTService.listTimeline("order-1");
    expect(timeline.success && timeline.data).toHaveLength(1_200);
    const occ =
      await OrderDeliverySSOTService.listDeliveryOccurrences("order-1");
    expect(occ.success && occ.data).toHaveLength(1_100);
  });
});
