import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import {
  normalizeReadOrderMoney,
  OrderDeliverySSOTService,
} from "@/core/mobility/delivery/services/OrderDeliverySSOTService";

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    functions: { invoke: vi.fn() },
    from: vi.fn(),
  },
}));

const mockedFrom = vi.mocked(supabase.from);

function makeChain(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  chain.select = vi.fn(() => chain);
  chain.eq = vi.fn(() => chain);
  chain.order = vi.fn(() => Promise.resolve(result));
  chain.single = vi.fn(() => Promise.resolve(result));
  return chain;
}

describe("normalizeReadOrderMoney (onda 21)", () => {
  it("aceita numero finito >= 0 e string numerica, arredondando pra 2 casas", () => {
    expect(normalizeReadOrderMoney(12.5)).toBe(12.5);
    expect(normalizeReadOrderMoney("12.5")).toBe(12.5);
    expect(normalizeReadOrderMoney(0)).toBe(0);
    expect(normalizeReadOrderMoney(10.123)).toBe(10.12);
  });

  it("rejeita negativo, NaN, infinito e texto sujo como ausencia (null)", () => {
    expect(normalizeReadOrderMoney(-5)).toBeNull();
    expect(normalizeReadOrderMoney(Number.NaN)).toBeNull();
    expect(normalizeReadOrderMoney(Number.POSITIVE_INFINITY)).toBeNull();
    expect(normalizeReadOrderMoney("abc")).toBeNull();
    expect(normalizeReadOrderMoney("")).toBeNull();
    expect(normalizeReadOrderMoney(null)).toBeNull();
    expect(normalizeReadOrderMoney(undefined)).toBeNull();
    expect(normalizeReadOrderMoney({})).toBeNull();
  });
});

describe("OrderDeliverySSOTService leitura de dinheiro (onda 21)", () => {
  beforeEach(() => {
    mockedFrom.mockReset();
  });

  it("getOrderById saneia o breakdown e os itens de uma linha suja", async () => {
    const orderRow = {
      id: "order-1",
      customer_profile_id: "customer-1",
      merchant_profile_id: "merchant-1",
      courier_profile_id: null,
      payment_mode: "direct_to_merchant",
      delivery_mode: "merchant_own_fleet",
      logistics_status: "pending",
      financial_status: "pending_payment",
      items_total: "abc",
      delivery_fee: -7,
      discount_total: 5,
      order_total: -100,
      platform_fee_amount: "x",
      merchant_net_amount: 30,
      courier_amount: null,
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-01T10:00:00.000Z",
    };
    const itemRow = {
      id: "item-1",
      order_id: "order-1",
      name: "Item",
      quantity: "2",
      unit_price: -10,
      addons_total: "lixo",
      line_total: "25.5",
      item_snapshot: {},
      metadata: {},
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-01T10:00:00.000Z",
    };

    mockedFrom.mockImplementation(((table: string) =>
      table === "order_items"
        ? makeChain({ data: [itemRow], error: null })
        : makeChain({ data: orderRow, error: null })) as never);

    const result = await OrderDeliverySSOTService.getOrderById("order-1");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.financial_breakdown).toEqual({
      items_total: 0,
      delivery_fee: 0,
      discount_total: 5,
      order_total: 0,
      platform_fee_amount: null,
      merchant_net_amount: 30,
      courier_amount: null,
    });
    expect(result.data.items).toHaveLength(1);
    expect(result.data.items[0].quantity).toBe(2);
    expect(result.data.items[0].unit_price).toBe(0);
    expect(result.data.items[0].addons_total).toBe(0);
    expect(result.data.items[0].line_total).toBe(25.5);
  });

  it("getOrderById preserva valores validos intactos", async () => {
    const orderRow = {
      id: "order-2",
      customer_profile_id: "customer-1",
      merchant_profile_id: "merchant-1",
      courier_profile_id: null,
      payment_mode: "direct_to_merchant",
      delivery_mode: "merchant_own_fleet",
      logistics_status: "pending",
      financial_status: "pending_payment",
      items_total: 50,
      delivery_fee: 7,
      discount_total: 0,
      order_total: 57,
      platform_fee_amount: null,
      merchant_net_amount: null,
      courier_amount: null,
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-01T10:00:00.000Z",
    };

    mockedFrom.mockImplementation((() =>
      makeChain({ data: orderRow, error: null })) as never);
    // itens: a segunda chamada (order_items) devolve lista vazia
    mockedFrom.mockImplementation(((table: string) =>
      table === "order_items"
        ? makeChain({ data: [], error: null })
        : makeChain({ data: orderRow, error: null })) as never);

    const result = await OrderDeliverySSOTService.getOrderById("order-2");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.financial_breakdown.items_total).toBe(50);
    expect(result.data.financial_breakdown.delivery_fee).toBe(7);
    expect(result.data.financial_breakdown.order_total).toBe(57);
  });
});
