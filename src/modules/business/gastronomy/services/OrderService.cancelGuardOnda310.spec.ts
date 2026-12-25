import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderService } from './OrderService';
import { OrderDeliverySSOTService } from '@/core/mobility/delivery/services/OrderDeliverySSOTService';

vi.mock('@/core/mobility/delivery/services/OrderDeliverySSOTService', () => ({
  OrderDeliverySSOTService: {
    getOrderById: vi.fn(),
    cancelOrder: vi.fn(),
  },
}));

const ssot = vi.mocked(OrderDeliverySSOTService);

function orderRecord(logisticsStatus: string) {
  return {
    id: 'order-1',
    customer_profile_id: 'customer-1',
    merchant_profile_id: 'merchant-1',
    courier_profile_id: null,
    source_context: {
      source_type: 'gastronomy',
      source_id: 'business-1',
      source_reference: 'Loja teste',
      source_metadata: {
        fulfillment_mode: 'delivery',
        customer_name: 'Cliente teste',
        customer_phone: '71999999999',
      },
    },
    payment_mode: 'direct_to_merchant',
    delivery_mode: 'merchant_own_fleet',
    logistics_status: logisticsStatus,
    financial_status: 'not_applicable',
    financial_breakdown: {
      items_total: 10,
      delivery_fee: 0,
      discount_total: 0,
      order_total: 10,
      platform_fee_amount: null,
      merchant_net_amount: null,
      courier_amount: null,
    },
    items: [],
    payment_method: 'cash',
    notes: null,
    proof_of_delivery: null,
    failure_reason: null,
    accepted_at: null,
    preparing_at: null,
    ready_for_pickup_at: null,
    picked_up_at: null,
    delivered_at: null,
    canceled_at: null,
    failed_at: null,
    created_at: '2026-12-18T00:00:00.000Z',
    updated_at: '2026-12-18T00:00:00.000Z',
  } as never;
}

function mockCurrent(logisticsStatus: string) {
  ssot.getOrderById.mockResolvedValue({
    success: true,
    data: orderRecord(logisticsStatus),
  } as never);
}

describe('OrderService.cancelOrder — guarda fail-closed (onda 310A)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ssot.cancelOrder.mockResolvedValue({
      success: true,
      data: orderRecord('canceled'),
    } as never);
  });

  it.each(['picked_up', 'delivered', 'failed'])(
    'rejeita cancelar pedido %s sem chamar o SSOT',
    async (status) => {
      mockCurrent(status);
      const result = await OrderService.cancelOrder('order-1', 'Cliente desistiu', 'actor-1');
      expect(result.data).toBeNull();
      expect(result.error).toContain('não pode ser cancelado');
      expect(ssot.cancelOrder).not.toHaveBeenCalled();
    },
  );

  it('rejeita motivo vazio/espaços sem chamar o SSOT', async () => {
    mockCurrent('pending');
    const result = await OrderService.cancelOrder('order-1', '   ', 'actor-1');
    expect(result.data).toBeNull();
    expect(result.error).toContain('motivo');
    expect(ssot.cancelOrder).not.toHaveBeenCalled();
  });

  it('erro de leitura do pedido atual não vira cancelamento', async () => {
    ssot.getOrderById.mockResolvedValue({
      success: false,
      data: null,
      error: 'Falha de leitura.',
    } as never);
    const result = await OrderService.cancelOrder('order-1', 'Cliente desistiu', 'actor-1');
    expect(result.data).toBeNull();
    expect(result.error).toBe('Falha de leitura.');
    expect(ssot.cancelOrder).not.toHaveBeenCalled();
  });

  it('já cancelado é idempotente: sucesso sem nova mutação', async () => {
    mockCurrent('canceled');
    const result = await OrderService.cancelOrder('order-1', 'Cliente desistiu', 'actor-1');
    expect(result.error).toBeNull();
    expect(result.data?.status).toBe('cancelled');
    expect(ssot.cancelOrder).not.toHaveBeenCalled();
  });

  it('cancela pedido em preparo com motivo aparado e reasonCode', async () => {
    mockCurrent('preparing');
    const result = await OrderService.cancelOrder('order-1', '  Item acabou  ', 'actor-1', {
      reasonCode: 'merchant_item_unavailable',
    });
    expect(result.error).toBeNull();
    expect(result.data?.status).toBe('cancelled');
    expect(ssot.cancelOrder).toHaveBeenCalledWith({
      order_id: 'order-1',
      reason: 'Item acabou',
      actor_profile_id: 'actor-1',
      reason_code: 'merchant_item_unavailable',
    });
  });
});
