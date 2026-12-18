import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase";
import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";
import * as ssotModule from "@/core/mobility/delivery/services/OrderDeliverySSOTService";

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
  chain.in = vi.fn(() => chain);
  chain.gte = vi.fn(() => chain);
  chain.lte = vi.fn(() => chain);
  chain.order = vi.fn(() => chain);
  // Leitura paginada por range (onda 296B): devolve a fatia pedida.
  chain.range = vi.fn((from: number, to: number) =>
    Promise.resolve({
      data: Array.isArray(result.data)
        ? result.data.slice(from, to + 1)
        : result.data,
      error: result.error,
    }),
  );
  chain.single = vi.fn(() => Promise.resolve(result));
  return chain;
}

function mockTables(orderRow: unknown, itemRows: unknown[] = []) {
  mockedFrom.mockImplementation(((table: string) =>
    table === "order_items"
      ? makeChain({ data: itemRows, error: null })
      : makeChain({ data: orderRow, error: null })) as never);
}

const validOrderRow = {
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

/**
 * Leitura de dinheiro do pedido — contrato FAIL-CLOSED (ondas 9/10).
 *
 * Arbitragem (onda-pc-1, frente residuo-entregas): a versao original
 * desta spec (onda 21) exigia um `normalizeReadOrderMoney` que saneava
 * dinheiro sujo em silencio (texto/negativo/NaN -> 0 ou null, >2 casas
 * arredondando) e um getOrderById que devolvia a linha suja "limpa".
 * Esse contrato foi REJEITADO por contradizer o SSOT de dinheiro do
 * sistema inteiro:
 * - statusFailClosed.spec.ts trava parseFinancialBreakdown/
 *   parseOrderItem lancando "Pedido corrompido" exatamente para
 *   null/texto/negativo/>2 casas ("nao viram R$ 0 silencioso");
 * - fareMoney.ts (SSOT de fare) e parseFareMoney: invalido -> null,
 *   nunca arredonda dinheiro invalido ate ele virar valido;
 * - sourceMetadata.ts (isValidMoney/parseDeliveryPricingSnapshot):
 *   dinheiro invalido nao e exibido nem repersistido;
 * - o unico caller de producao (useOrderDelivery) converte
 *   success:false em estado de erro da tela — o sistema espera o erro
 *   explicito, nao um breakdown zerado.
 * Dinheiro legado sujo (era das constraints NOT VALID) le-se como erro
 * explicito "Pedido corrompido", nunca como R$ 0 silencioso. Por isso
 * `normalizeReadOrderMoney` NAO nasce: seria um segundo SSOT de
 * dinheiro com semantica oposta ao moneyValue vigente.
 */
describe("OrderDeliverySSOTService leitura de dinheiro (fail-closed)", () => {
  beforeEach(() => {
    mockedFrom.mockReset();
  });

  it("o servico nao expoe normalizador silencioso de dinheiro", () => {
    expect("normalizeReadOrderMoney" in ssotModule).toBe(false);
  });

  it("getOrderById preserva valores validos intactos", async () => {
    mockTables(validOrderRow, []);

    const result = await OrderDeliverySSOTService.getOrderById("order-2");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.financial_breakdown.items_total).toBe(50);
    expect(result.data.financial_breakdown.delivery_fee).toBe(7);
    expect(result.data.financial_breakdown.order_total).toBe(57);
  });

  it("getOrderById aceita DECIMAL valido como string numerica (PostgREST)", async () => {
    mockTables(
      {
        ...validOrderRow,
        items_total: "50.00",
        delivery_fee: "7",
        discount_total: "0.00",
        order_total: "57.00",
      },
      [],
    );

    const result = await OrderDeliverySSOTService.getOrderById("order-2");

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.financial_breakdown).toEqual({
      items_total: 50,
      delivery_fee: 7,
      discount_total: 0,
      order_total: 57,
      platform_fee_amount: null,
      merchant_net_amount: null,
      courier_amount: null,
    });
  });

  it("getOrderById rejeita linha suja com erro explicito, sem zerar silencioso", async () => {
    const dirtyOrderRow = {
      ...validOrderRow,
      id: "order-1",
      items_total: "abc",
      delivery_fee: -7,
      discount_total: 5,
      order_total: -100,
      platform_fee_amount: "x",
      merchant_net_amount: 30,
    };
    const dirtyItemRow = {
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
    mockTables(dirtyOrderRow, [dirtyItemRow]);

    const result = await OrderDeliverySSOTService.getOrderById("order-1");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toMatch(/Pedido corrompido/);
  });

  it("getOrderById rejeita item com dinheiro sujo mesmo com breakdown valido", async () => {
    const dirtyItemRow = {
      id: "item-1",
      order_id: "order-2",
      name: "Item",
      quantity: 1,
      unit_price: -10,
      addons_total: 0,
      line_total: -10,
      item_snapshot: {},
      metadata: {},
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-01T10:00:00.000Z",
    };
    mockTables(validOrderRow, [dirtyItemRow]);

    const result = await OrderDeliverySSOTService.getOrderById("order-2");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toMatch(/Pedido corrompido/);
  });

  it("getOrderById rejeita breakdown divergente (order_total != itens + taxa - desconto)", async () => {
    mockTables({ ...validOrderRow, order_total: 999 }, []);

    const result = await OrderDeliverySSOTService.getOrderById("order-2");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toMatch(/divergente/);
  });

  it("getOrderById rejeita dinheiro com mais de 2 casas (nao arredonda pra validar)", async () => {
    mockTables(
      { ...validOrderRow, delivery_fee: 10.123, order_total: 60.12 },
      [],
    );

    const result = await OrderDeliverySSOTService.getOrderById("order-2");

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toMatch(/mais de 2 casas/);
  });
});
