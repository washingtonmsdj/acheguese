import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderService } from './OrderService';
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

function makeOrderRecord(): OrderRecord {
  return {
    id: 'order-1',
    customer_profile_id: 'customer-1',
    merchant_profile_id: 'merchant-1',
    courier_profile_id: null,
    source_context: {
      source_type: 'gastronomy',
      source_id: 'biz-1',
      source_reference: null,
      source_metadata: { fulfillment_mode: 'delivery', customer_name: 'Cliente' },
    },
    payment_mode: 'direct_to_merchant',
    delivery_mode: 'merchant_own_fleet',
    logistics_status: 'preparing',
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
    items: [],
    payment_method: 'pix',
    notes: null,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:30:00.000Z',
  } as OrderRecord;
}

describe('OrderService.getOrder — historico de status (onda 284)', () => {
  beforeEach(() => {
    mockedGetOrderById.mockReset();
    mockedListTimeline.mockReset();
    mockedPricing.mockReset();
    mockedGetOrderById.mockResolvedValue({ success: true, data: makeOrderRecord() });
    mockedPricing.mockResolvedValue(null);
  });

  it('devolve os eventos da timeline no pedido retornado (nao no objeto descartado pelo enrich)', async () => {
    mockedListTimeline.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'evt-1',
          order_id: 'order-1',
          event_type: 'order_created',
          from_logistics_status: null,
          to_logistics_status: 'pending',
          actor_profile_id: 'customer-1',
          actor_role: 'customer',
          reason: null,
          metadata: {},
          created_at: '2026-12-01T10:00:00.000Z',
        },
        {
          id: 'evt-2',
          order_id: 'order-1',
          event_type: 'order_preparing',
          from_logistics_status: 'accepted',
          to_logistics_status: 'preparing',
          actor_profile_id: 'merchant-1',
          actor_role: 'merchant',
          reason: null,
          metadata: {},
          created_at: '2026-12-01T10:20:00.000Z',
        },
      ],
    });

    const result = await OrderService.getOrder('order-1');

    expect(result.error).toBeNull();
    expect(result.data?.status_history).toHaveLength(2);
    expect(result.data?.status_history[0]).toMatchObject({
      id: 'evt-1',
      from_status: null,
      to_status: 'pending',
    });
    expect(result.data?.status_history[1]).toMatchObject({
      id: 'evt-2',
      from_status: 'confirmed',
      to_status: 'preparing',
    });
  });

  it('timeline vazia provada continua vazia, sem erro', async () => {
    mockedListTimeline.mockResolvedValue({ success: true, data: [] });

    const result = await OrderService.getOrder('order-1');

    expect(result.error).toBeNull();
    expect(result.data?.status_history).toEqual([]);
  });

  it('falha ao ler a timeline e erro, nao historico vazio fingido', async () => {
    mockedListTimeline.mockResolvedValue({
      success: false,
      error: 'Falha ao ler order_timeline_events.',
    });

    const result = await OrderService.getOrder('order-1');

    expect(result.data).toBeNull();
    expect(result.error).toContain('order_timeline_events');
  });
});
