import { describe, expect, it } from "vitest";
import { SettlementContextService } from "../SettlementContextService";

/**
 * Onda 314B — breakdown parcial fail-closed.
 *
 * A consistência só era exigida com os três componentes presentes
 * (merchant_net + platform_fee + courier). Com merchant_net explícito e
 * só um dos outros, a soma das partes conhecidas podia superar o
 * order_total: o breakdown afirmava repartir mais dinheiro do que o
 * pedido vale, e esse valor seguia para o RPC de criação da entrega.
 */
describe("SettlementContextService breakdown parcial (onda314b)", () => {
  const base = { items_total: 120, delivery_fee: 10, discount_total: 5 }; // total 125

  it("rejeita merchant_net + platform_fee acima do order_total (sem courier)", () => {
    expect(() =>
      SettlementContextService.calculateFinancialBreakdown({
        ...base,
        platform_fee_amount: 8,
        merchant_net_amount: 120,
      }),
    ).toThrow(/merchant_net_amount/i);
  });

  it("rejeita merchant_net + courier acima do order_total (sem platform_fee)", () => {
    expect(() =>
      SettlementContextService.calculateFinancialBreakdown({
        ...base,
        courier_amount: 12,
        merchant_net_amount: 120,
      }),
    ).toThrow(/merchant_net_amount/i);
  });

  it("rejeita platform_fee sozinha acima do total com merchant_net explícito", () => {
    expect(() =>
      SettlementContextService.calculateFinancialBreakdown({
        ...base,
        platform_fee_amount: 130,
        merchant_net_amount: 0,
      }),
    ).toThrow(/merchant_net_amount/i);
  });

  it("aceita parcial consistente: resto ainda não repartido é legítimo", () => {
    const breakdown = SettlementContextService.calculateFinancialBreakdown({
      ...base,
      platform_fee_amount: 8,
      merchant_net_amount: 105,
    });
    expect(breakdown.order_total).toBe(125);
    expect(breakdown.merchant_net_amount).toBe(105);
    expect(breakdown.courier_amount).toBeNull();
  });

  it("aceita parcial que fecha exato no total (centavos)", () => {
    const breakdown = SettlementContextService.calculateFinancialBreakdown({
      items_total: 10.1,
      delivery_fee: 0.2,
      discount_total: 0,
      courier_amount: 0.3,
      merchant_net_amount: 10,
    });
    expect(breakdown.order_total).toBe(10.3);
    expect(breakdown.merchant_net_amount).toBe(10);
  });

  it("preserva o caminho completo consistente e o calculado", () => {
    expect(
      SettlementContextService.calculateFinancialBreakdown({
        ...base,
        platform_fee_amount: 8,
        courier_amount: 12,
        merchant_net_amount: 105,
      }).merchant_net_amount,
    ).toBe(105);
    expect(
      SettlementContextService.calculateFinancialBreakdown({
        ...base,
        platform_fee_amount: 8,
      }).merchant_net_amount,
    ).toBe(117);
  });
});
