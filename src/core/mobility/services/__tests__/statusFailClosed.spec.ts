import { describe, expect, it } from "vitest";
import { toRideRequestContract } from "../RideRequestContractMapper";
import {
  normalizeFinancialStatus,
  normalizeLogisticsStatus,
} from "../../delivery/services/OrderDeliverySSOTService";
import { normalizeGastronomyStatus } from "@/core/verticals/gastronomy/hooks/useGastronomyStatus";

const ride = (status: string) =>
  toRideRequestContract({
    id: "r1", passenger_profile_id: "p1", driver_profile_id: null,
    source_id: null, ride_mode: "ride", origin: "A", destination: "B",
    origin_lat: 0, origin_lng: 0, destination_lat: 0, destination_lng: 0,
    status, suggested_price: null, final_price: null,
    driver_assigned_at: null, passenger_boarded_at: null,
    payment_method: null, departure_time: null, observation: null,
    driver_accepted_at: null, started_at: null, completed_at: null,
    passenger_confirmed_at: null, cancelled_at: null,
    created_at: "2026-01-01", updated_at: "2026-01-01",
  } as never);

describe("status fail-closed (mappers onda8)", () => {
  it("corrida: desconhecido/nulo vira failed, nunca requested aberto", () => {
    expect(ride("inventado").status).toBe("failed");
    expect(ride("").status).toBe("failed");
    expect(ride("requested").status).toBe("requested");
    expect(ride("pending").status).toBe("requested"); // alias legado
    expect(ride("cancelled").status).toBe("cancelled");
  });
  it("pedido: logística desconhecida failed, financeiro nunca pago", () => {
    expect(normalizeLogisticsStatus("inventado")).toBe("failed");
    expect(normalizeLogisticsStatus(null)).toBe("failed");
    expect(normalizeLogisticsStatus("preparing")).toBe("preparing");
    expect(normalizeFinancialStatus("inventado")).toBe("pending_payment");
    expect(normalizeFinancialStatus(undefined)).toBe("pending_payment");
    expect(normalizeFinancialStatus("paid")).toBe("paid");
  });
  it("gastronomia: desconhecido nunca active", () => {
    expect(normalizeGastronomyStatus("inventado")).toBe("inactive");
    expect(normalizeGastronomyStatus(null)).toBe("inactive");
    expect(normalizeGastronomyStatus("active")).toBe("active");
  });
});

import {
  assertDeliveryMode,
  assertPaymentMode,
  parseFinancialBreakdown,
  parseOrderItem,
  parseOrderRecord,
} from "../../delivery/services/OrderDeliverySSOTService";

describe("dinheiro fail-closed na leitura (pagamentos/mappers onda9)", () => {
  const breakdown = {
    items_total: "100.00", delivery_fee: 10, discount_total: 5,
    order_total: 105, platform_fee_amount: null,
    merchant_net_amount: null, courier_amount: null,
  };
  it("breakdown valido (DECIMAL string) passa normalizado", () => {
    expect(parseFinancialBreakdown(breakdown).order_total).toBe(105);
  });
  it("null/texto/negativo/3 casas nao viram R$ 0 silencioso", () => {
    for (const bad of [null, undefined, "", "abc", -1, 10.999, Number.NaN]) {
      expect(() =>
        parseFinancialBreakdown({ ...breakdown, order_total: bad }),
      ).toThrow(/corrompido/);
    }
  });
  it("order_total divergente e split divergente sao rejeitados", () => {
    expect(() =>
      parseFinancialBreakdown({ ...breakdown, order_total: 999 }),
    ).toThrow(/divergente/);
    expect(() =>
      parseFinancialBreakdown({
        ...breakdown, platform_fee_amount: 10,
        merchant_net_amount: 90, courier_amount: 10,
      }),
    ).toThrow(/split/);
    expect(() =>
      parseFinancialBreakdown({ ...breakdown, courier_amount: 200 }),
    ).toThrow(/supera/);
  });
  const item = {
    id: "i1", order_id: "o1", name: "Pizza", quantity: 2,
    unit_price: "50.00", addons_total: 10, line_total: 110,
    item_snapshot: { addons: [] }, metadata: {},
    created_at: "2026-01-01", updated_at: "2026-01-01",
  };
  it("item valido passa; quantity fracionaria e line_total divergente nao", () => {
    expect(parseOrderItem(item).line_total).toBe(110);
    expect(() => parseOrderItem({ ...item, quantity: 1.5 })).toThrow(/quantity/);
    expect(() => parseOrderItem({ ...item, quantity: 0 })).toThrow(/quantity/);
    expect(() => parseOrderItem({ ...item, line_total: 100 })).toThrow(/line_total/);
    expect(() => parseOrderItem({ ...item, unit_price: null })).toThrow(/corrompido/);
  });
  it("payment/delivery mode desconhecido nao passa como cast cru", () => {
    expect(assertPaymentMode("direct_to_merchant")).toBe("direct_to_merchant");
    expect(() => assertPaymentMode("inventado")).toThrow(/payment_mode/);
    expect(() => assertPaymentMode(null)).toThrow(/payment_mode/);
    expect(assertDeliveryMode("merchant_own_fleet")).toBe("merchant_own_fleet");
    expect(() => assertDeliveryMode("teleporte")).toThrow(/delivery_mode/);
  });
});

describe("items_total x soma dos itens (pagamentos/mappers onda10)", () => {
  const row = {
    id: "o1", customer_profile_id: "c1", merchant_profile_id: "m1",
    source_type: "gastronomy", payment_mode: "direct_to_merchant",
    delivery_mode: "merchant_own_fleet",
    logistics_status: "preparing", financial_status: "pending_payment",
    items_total: 110, delivery_fee: 10, discount_total: 0, order_total: 120,
    platform_fee_amount: null, merchant_net_amount: null, courier_amount: null,
    created_at: "2026-01-01", updated_at: "2026-01-01",
  };
  const item = parseOrderItem({
    id: "i1", order_id: "o1", name: "Pizza", quantity: 2,
    unit_price: 50, addons_total: 10, line_total: 110,
    item_snapshot: { addons: [] }, metadata: {},
    created_at: "2026-01-01", updated_at: "2026-01-01",
  });
  it("soma fechando passa; divergente e erro explicito", () => {
    expect(parseOrderRecord(row, [item]).financial_breakdown.items_total).toBe(110);
    expect(() => parseOrderRecord({ ...row, items_total: 100, order_total: 110 }, [item]))
      .toThrow(/soma dos line_total/);
  });
});
