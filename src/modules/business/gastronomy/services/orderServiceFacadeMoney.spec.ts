import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderService } from './OrderService';
import { isValidMoney } from '@/core/mobility/delivery/order/sourceMetadata';
import { OrderDeliverySSOTService } from '@/core/mobility/delivery/services/OrderDeliverySSOTService';
import { OrderDeliveryLinkReadService } from '@/core/mobility/delivery/services/OrderDeliveryLinkReadService';
import type {
  OrderItemAddonSnapshot,
  OrderRecord,
} from '@/core/mobility/delivery/order/types';

vi.mock('@/core/mobility/delivery/services/OrderDeliverySSOTService', () => ({
  OrderDeliverySSOTService: {
    getOrderById: vi.fn(),
    listTimeline: vi.fn(),
  },
}));

vi.mock('@/core/mobility/delivery/services/OrderDeliveryLinkReadService', () => ({
  OrderDeliveryLinkReadService: {
    getLatestPricingByOrderId: vi.fn(),
  },
}));

const mockedGetOrderById = vi.mocked(OrderDeliverySSOTService.getOrderById);
const mockedListTimeline = vi.mocked(OrderDeliverySSOTService.listTimeline);
const mockedPricing = vi.mocked(OrderDeliveryLinkReadService.getLatestPricingByOrderId);

function makeOrderRecord(
  sourceMetadata: Record<string, unknown>,
  addons: OrderItemAddonSnapshot[],
): OrderRecord {
  return {
    id: 'order-1',
    customer_profile_id: 'customer-1',
    merchant_profile_id: 'merchant-1',
    courier_profile_id: null,
    source_context: {
      source_type: 'gastronomy',
      source_id: 'biz-1',
      source_reference: null,
      source_metadata: sourceMetadata,
    },
    payment_mode: 'direct_to_merchant',
    delivery_mode: 'merchant_own_fleet',
    logistics_status: 'pending',
    financial_status: 'pending_payment',
    financial_breakdown: {
      items_total: 50,
      delivery_fee: 7,
      discount_total: 0,
      order_total: 57,
      platform_fee_amount: null,
      merchant_net_amount: null,
      courier_amount: null,
    },
    settlement_context: {
      payment_mode: 'direct_to_merchant',
      delivery_mode: 'merchant_own_fleet',
      breakdown: {
        items_total: 50,
        delivery_fee: 7,
        discount_total: 0,
        order_total: 57,
      },
      settlement_execution_enabled: false,
      settlement_reason: 'direct_to_merchant',
    },
    items: [
      {
        id: 'item-1',
        order_id: 'order-1',
        name: 'Pizza',
        quantity: 1,
        unit_price: 50,
        addons_total: 0,
        line_total: 50,
        item_snapshot: { addons },
        metadata: {},
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      },
    ],
    payment_method: null,
    notes: null,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
  };
}

// sanitizeFacadeMoney (onda 22) nao existe mais no facade: o gate de
// dinheiro de leitura atual e isValidMoney, SSOT em sourceMetadata
// (finito, >= 0, no maximo 2 casas; string nao e dinheiro provado).
describe('isValidMoney (gate atual do dinheiro de leitura)', () => {
  it('aceita numero finito >= 0 (zero e preco provado)', () => {
    expect(isValidMoney(0)).toBe(true);
    expect(isValidMoney(12.5)).toBe(true);
  });

  it('rejeita negativo, NaN, infinito e nao-numero', () => {
    expect(isValidMoney(-5)).toBe(false);
    expect(isValidMoney(Number.NaN)).toBe(false);
    expect(isValidMoney(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidMoney('12')).toBe(false);
    expect(isValidMoney(null)).toBe(false);
    expect(isValidMoney(undefined)).toBe(false);
    expect(isValidMoney({})).toBe(false);
  });
});

describe('OrderService facade — dinheiro de leitura (onda 22)', () => {
  beforeEach(() => {
    mockedGetOrderById.mockReset();
    mockedListTimeline.mockReset();
    mockedPricing.mockReset();
    mockedListTimeline.mockResolvedValue({ success: true, data: [] });
  });

  it('metadata negativa/NaN vira ausencia; custo negativo da corrida cai pro proximo candidato provado', async () => {
    mockedGetOrderById.mockResolvedValue({
      success: true,
      data: makeOrderRecord(
        {
          delivery_items_subtotal: -50,
          delivery_fee_customer: Number.NaN,
          delivery_order_total: 57,
          delivery_pricing: {
            items_subtotal: 50,
            fee_charged_to_customer: 7,
            order_total: 57,
            courier_cost: -9,
            margin: -3,
            currency: 'BRL',
          },
        },
        [{ name: 'Borda', unit_price: -4, quantity: 0, total_price: 0 }],
      ),
    });
    // final_price negativo nao e custo provado; suggested_price valido e.
    mockedPricing.mockResolvedValue({ final_price: -30, suggested_price: 12 });

    const result = await OrderService.getOrder('order-1');

    expect(result.error).toBeNull();
    expect(result.data?.delivery_items_subtotal).toBeNull();
    expect(result.data?.delivery_fee_customer).toBeNull();
    expect(result.data?.delivery_order_total).toBe(57);
    expect(result.data?.delivery_courier_cost).toBe(12);
    // margem = taxa do breakdown (7, ja provada na onda 21) - custo provado (12)
    expect(result.data?.delivery_margin).toBe(-5);
    // Adicional corrompido vira ausencia declarada (null), nao zero/1
    // fingidos; o nome segue para a cozinha saber o que foi pedido.
    const addon = result.data?.items[0].addons[0];
    expect(addon?.addon_name).toBe('Borda');
    expect(addon?.addon_price).toBeNull();
    expect(addon?.quantity).toBeNull();
  });

  it('adicional so sai provado como conjunto: total divergente, >2 casas e quantity fracionaria viram ausencia; zero provado fica', async () => {
    mockedGetOrderById.mockResolvedValue({
      success: true,
      data: makeOrderRecord({}, [
        // total_price nao fecha com unit_price * quantity
        { name: 'Divergente', unit_price: 5, quantity: 2, total_price: 999 },
        // preco com mais de 2 casas nao e dinheiro BRL provado
        { name: 'TresCasas', unit_price: 4.999, quantity: 1, total_price: 5 },
        // quantity fracionaria nao e contagem de unidades
        { name: 'Fracionado', unit_price: 3, quantity: 1.5, total_price: 4.5 },
        // NaN/negativo (casos do #717 adaptados): ausencia, nunca 0/1 fingidos
        { name: 'NaN', unit_price: Number.NaN, quantity: 1, total_price: 0 },
        { name: 'Negativo', unit_price: 3, quantity: -2, total_price: -6 },
        // gratis provado: zero e preco, nao ausencia
        { name: 'Cortesia', unit_price: 0, quantity: 1, total_price: 0 },
      ]),
    });
    mockedPricing.mockResolvedValue(null);

    const result = await OrderService.getOrder('order-1');

    expect(result.error).toBeNull();
    const addons = result.data?.items[0].addons ?? [];
    expect(addons.map((addon) => [addon.addon_name, addon.addon_price, addon.quantity])).toEqual([
      ['Divergente', null, null],
      ['TresCasas', null, null],
      ['Fracionado', null, null],
      ['NaN', null, null],
      ['Negativo', null, null],
      ['Cortesia', 0, 1],
    ]);
  });

  it('margem negativa legitima do pricing e preservada quando nao ha custo de corrida', async () => {
    mockedGetOrderById.mockResolvedValue({
      success: true,
      data: makeOrderRecord(
        {
          delivery_fee_customer: 10,
          delivery_pricing: {
            items_subtotal: 50,
            fee_charged_to_customer: 10,
            order_total: 60,
            courier_cost: null,
            margin: -3,
            currency: 'BRL',
          },
        },
        [],
      ),
    });
    mockedPricing.mockResolvedValue(null);

    const result = await OrderService.getOrder('order-1');

    expect(result.error).toBeNull();
    expect(result.data?.delivery_courier_cost).toBeNull();
    expect(result.data?.delivery_margin).toBe(-3);
  });

  it('linha valida sai intacta (metadata, pricing, corrida e adicional provados)', async () => {
    mockedGetOrderById.mockResolvedValue({
      success: true,
      data: makeOrderRecord(
        {
          delivery_items_subtotal: 50,
          delivery_fee_customer: 10,
          delivery_order_total: 60,
          delivery_pricing: {
            items_subtotal: 50,
            fee_charged_to_customer: 10,
            order_total: 60,
            courier_cost: 8,
            margin: 2,
            currency: 'BRL',
          },
        },
        [{ name: 'Queijo extra', unit_price: 5, quantity: 2, total_price: 10 }],
      ),
    });
    mockedPricing.mockResolvedValue({ final_price: 9, suggested_price: 11 });

    const result = await OrderService.getOrder('order-1');

    expect(result.error).toBeNull();
    expect(result.data?.delivery_items_subtotal).toBe(50);
    expect(result.data?.delivery_fee_customer).toBe(10);
    expect(result.data?.delivery_order_total).toBe(60);
    // custo do pricing gravado tem precedencia sobre o preco da corrida
    expect(result.data?.delivery_courier_cost).toBe(8);
    expect(result.data?.delivery_margin).toBe(2);
    const addon = result.data?.items[0].addons[0];
    expect(addon?.addon_price).toBe(5);
    expect(addon?.quantity).toBe(2);
  });
});
