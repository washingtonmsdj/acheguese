import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderService } from './OrderService';
import { OrderDeliverySSOTService } from '@/core/mobility/delivery/services/OrderDeliverySSOTService';
import { OrderDeliveryLinkReadService } from '@/core/mobility/delivery/services/OrderDeliveryLinkReadService';
import type { OrderRecord } from '@/core/mobility/delivery/order/types';
import type { LogisticsStatus } from '@/core/mobility/delivery/logistics/types';

vi.mock('@/core/mobility/delivery/services/OrderDeliverySSOTService', () => ({
  OrderDeliverySSOTService: {
    listOrdersBySource: vi.fn(),
  },
}));

vi.mock('@/core/mobility/delivery/services/OrderDeliveryLinkReadService', () => ({
  OrderDeliveryLinkReadService: {
    getLatestPricingByOrderId: vi.fn(),
  },
}));

const mockedList = vi.mocked(OrderDeliverySSOTService.listOrdersBySource);
const mockedPricing = vi.mocked(OrderDeliveryLinkReadService.getLatestPricingByOrderId);

function makeOrder(
  id: string,
  logisticsStatus: LogisticsStatus,
  createdAt: string,
): OrderRecord {
  return {
    id,
    customer_profile_id: 'customer-1',
    merchant_profile_id: 'merchant-1',
    courier_profile_id: null,
    source_context: {
      source_type: 'gastronomy',
      source_id: 'biz-1',
      source_reference: null,
      source_metadata: { fulfillment_mode: 'takeout' },
    },
    payment_mode: 'direct_to_merchant',
    delivery_mode: 'merchant_own_fleet',
    logistics_status: logisticsStatus,
    financial_status: 'pending_payment',
    financial_breakdown: {
      items_total: 50,
      delivery_fee: 0,
      discount_total: 0,
      order_total: 50,
      platform_fee_amount: null,
      merchant_net_amount: null,
      courier_amount: null,
    },
    settlement_context: {
      payment_mode: 'direct_to_merchant',
      delivery_mode: 'merchant_own_fleet',
      breakdown: {
        items_total: 50,
        delivery_fee: 0,
        discount_total: 0,
        order_total: 50,
      },
      settlement_execution_enabled: false,
      settlement_reason: 'direct_to_merchant',
    },
    items: [],
    payment_method: null,
    notes: null,
    created_at: createdAt,
    updated_at: createdAt,
  } as OrderRecord;
}

describe('OrderService.listOrders — filtro cancelados (onda 302A)', () => {
  beforeEach(() => {
    mockedList.mockReset();
    mockedPricing.mockReset();
    mockedPricing.mockResolvedValue(null);
  });

  it('cancelados inclui failed (exibido como cancelado), mesclado por data desc', async () => {
    const canceled = makeOrder('order-canceled', 'canceled', '2026-12-01T10:00:00.000Z');
    const failed = makeOrder('order-failed', 'failed', '2026-12-02T10:00:00.000Z');
    mockedList.mockImplementation(async (_source, _id, filters) => ({
      success: true,
      data:
        filters?.logistics_status === 'canceled'
          ? [canceled]
          : filters?.logistics_status === 'failed'
            ? [failed]
            : [],
    }));

    const result = await OrderService.listOrders('biz-1', { status: 'cancelled' });

    expect(result.error).toBeNull();
    expect(result.data?.map((order) => order.id)).toEqual([
      'order-failed',
      'order-canceled',
    ]);
    expect(result.data?.every((order) => order.status === 'cancelled')).toBe(true);
  });

  it('falha numa das leituras nao vira lista parcial de sucesso', async () => {
    mockedList.mockImplementation(async (_source, _id, filters) =>
      filters?.logistics_status === 'failed'
        ? { success: false, error: 'leitura indisponível' }
        : { success: true, data: [makeOrder('order-canceled', 'canceled', '2026-12-01T10:00:00.000Z')] },
    );

    const result = await OrderService.listOrders('biz-1', { status: 'cancelled' });

    expect(result.data).toBeNull();
    expect(result.error).toContain('indisponível');
  });

  it('limit vale sobre a lista mesclada, nao por status logistico', async () => {
    mockedList.mockImplementation(async (_source, _id, filters) => ({
      success: true,
      data:
        filters?.logistics_status === 'canceled'
          ? [makeOrder('order-canceled', 'canceled', '2026-12-01T10:00:00.000Z')]
          : [makeOrder('order-failed', 'failed', '2026-12-02T10:00:00.000Z')],
    }));

    const result = await OrderService.listOrders('biz-1', {
      status: 'cancelled',
      limit: 1,
    });

    expect(result.error).toBeNull();
    expect(result.data?.map((order) => order.id)).toEqual(['order-failed']);
  });

  it('status simples segue uma leitura so', async () => {
    mockedList.mockResolvedValue({
      success: true,
      data: [makeOrder('order-pending', 'pending', '2026-12-01T10:00:00.000Z')],
    });

    const result = await OrderService.listOrders('biz-1', { status: 'pending' });

    expect(result.error).toBeNull();
    expect(result.data?.map((order) => order.id)).toEqual(['order-pending']);
    expect(mockedList).toHaveBeenCalledTimes(1);
    expect(mockedList.mock.calls[0][2]).toMatchObject({ logistics_status: 'pending' });
  });
});
