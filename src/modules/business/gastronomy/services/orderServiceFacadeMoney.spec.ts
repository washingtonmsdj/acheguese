import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderService, sanitizeFacadeMoney } from './OrderService';
import { OrderDeliverySSOTService } from '@/core/mobility/delivery/services/OrderDeliverySSOTService';
import { OrderDeliveryLinkReadService } from '@/core/mobility/delivery/services/OrderDeliveryLinkReadService';
import type { OrderRecord } from '@/core/mobility/delivery/order/types';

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
  addons: Array<Record<string, unknown>>,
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
    settlement_context: {},
    items: [
      {
        id: 'item-1',
        order_id: 'order-1',
        name: 'Pizza',
        quantity: 1,
        unit_price: 50,
        addons_total: 0,
        line_total: 50,
        item_snapshot: { addons: addons as never },
        metadata: {},
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      },
    ],
    payment_method: null,
    notes: null,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
  } as OrderRecord;
}

describe('sanitizeFacadeMoney (onda 22)', () => {
  it('aceita numero finito >= 0 (zero e preco provado)', () => {
    expect(sanitizeFacadeMoney(0)).toBe(0);
    expect(sanitizeFacadeMoney(12.5)).toBe(12.5);
  });

  it('rejeita negativo, NaN, infinito e nao-numero como ausencia (null)', () => {
    expect(sanitizeFacadeMoney(-5)).toBeNull();
    expect(sanitizeFacadeMoney(Number.NaN)).toBeNull();
    expect(sanitizeFacadeMoney(Number.POSITIVE_INFINITY)).toBeNull();
    expect(sanitizeFacadeMoney('12')).toBeNull();
    expect(sanitizeFacadeMoney(null)).toBeNull();
    expect(sanitizeFacadeMoney(undefined)).toBeNull();
    expect(sanitizeFacadeMoney({})).toBeNull();
  });
});

describe('OrderService facade — dinheiro de leitura (onda 22)', () => {
  beforeEach(() => {
    mockedGetOrderById.mockReset();
    mockedListTimeline.mockReset();
    mockedPricing.mockReset();
    mockedListTimeline.mockResolvedValue({ success: true, data: [] } as never);
  });

  it('metadata negativa/NaN vira ausencia; custo negativo da corrida cai pro proximo candidato provado', async () => {
    mockedGetOrderById.mockResolvedValue({
      success: true,
      data: makeOrderRecord(
        {
          delivery_items_subtotal: -50,
          delivery_fee_customer: Number.NaN,
          delivery_order_total: 57,
          delivery_pricing: { courier_cost: -9, margin: -3 },
        },
        [{ name: 'Borda', unit_price: -4, quantity: 0 }],
      ),
    } as never);
    // final_price negativo nao e custo provado; suggested_price valido e.
    mockedPricing.mockResolvedValue({ final_price: -30, suggested_price: 12 } as never);

    const result = await OrderService.getOrder('order-1');

    expect(result.error).toBeNull();
    expect(result.data?.delivery_items_subtotal).toBeNull();
    expect(result.data?.delivery_fee_customer).toBeNull();
    expect(result.data?.delivery_order_total).toBe(57);
    expect(result.data?.delivery_courier_cost).toBe(12);
    // margem = taxa do breakdown (7, ja provada na onda 21) - custo provado (12)
    expect(result.data?.delivery_margin).toBe(-5);
    const addon = result.data?.items[0].addons[0];
    expect(addon?.addon_price).toBe(0);
    expect(addon?.quantity).toBe(1);
  });

  it('margem negativa legitima do pricing e preservada quando nao ha custo de corrida', async () => {
    mockedGetOrderById.mockResolvedValue({
      success: true,
      data: makeOrderRecord(
        {
          delivery_fee_customer: 10,
          delivery_pricing: { courier_cost: null, margin: -3 },
        },
        [],
      ),
    } as never);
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
          delivery_pricing: { courier_cost: 8, margin: 2 },
        },
        [{ name: 'Queijo extra', unit_price: 5, quantity: 2 }],
      ),
    } as never);
    mockedPricing.mockResolvedValue({ final_price: 9, suggested_price: 11 } as never);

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
