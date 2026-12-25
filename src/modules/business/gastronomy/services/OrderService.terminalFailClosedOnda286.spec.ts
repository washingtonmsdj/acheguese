import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderService } from './OrderService';
import { OrderDeliverySSOTService } from '@/core/mobility/delivery/services/OrderDeliverySSOTService';

vi.mock('@/core/mobility/delivery/services/OrderDeliverySSOTService', () => ({
  OrderDeliverySSOTService: {
    getOrderById: vi.fn(),
    cancelOrder: vi.fn(),
    transitionFinancialStatus: vi.fn(),
    transitionLogisticsStatus: vi.fn(),
    markDelivered: vi.fn(),
    markPickedUp: vi.fn(),
  },
}));

const ssot = vi.mocked(OrderDeliverySSOTService);

const LOGISTICS: Record<string, string> = {
  pending: 'pending',
  delivered: 'delivered',
  completed: 'delivered',
  cancelled: 'canceled',
};

function orderRecord(logistics_status: string) {
  return {
    id: 'order-1',
    logistics_status,
    merchant_profile_id: 'biz-1',
    customer_profile_id: 'customer-1',
    courier_profile_id: null,
    source_context: { source_id: 'biz-1', source_reference: null, source_metadata: {} },
    financial_breakdown: { items_total: 50, delivery_fee: 0, discount_total: 0, order_total: 50 },
    financial_status: 'pending_payment',
    payment_method: 'pix',
    notes: null,
    created_at: '2026-12-18T00:00:00.000Z',
    updated_at: '2026-12-18T00:00:00.000Z',
    items: [],
  };
}

function mockCurrentOrder(overrides: Record<string, unknown> = {}) {
  const status = String(overrides.status ?? 'pending');
  ssot.getOrderById.mockResolvedValue({
    success: true,
    data: orderRecord(LOGISTICS[status] ?? 'pending'),
  } as never);
  vi.spyOn(OrderService, 'getOrder').mockResolvedValue({
    data: {
      id: 'order-1',
      status: 'pending',
      payment_method: 'pix',
      payment_status: 'pending_payment',
      ...overrides,
    } as never,
    error: null,
  });
}

describe('OrderService estados terminais fail-closed (onda 286A)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('não confirma pagamento de pedido cancelado', async () => {
    mockCurrentOrder({ status: 'cancelled' });
    const result = await OrderService.confirmOrderPayment('order-1', 'actor-1');
    expect(result.data).toBeNull();
    expect(result.error).toContain('cancelado');
    expect(ssot.transitionFinancialStatus).not.toHaveBeenCalled();
  });

  it('cancelado já pago não vira sucesso idempotente', async () => {
    mockCurrentOrder({ status: 'cancelled', payment_status: 'paid' });
    const result = await OrderService.confirmOrderPayment('order-1', 'actor-1');
    expect(result.data).toBeNull();
    expect(result.error).toContain('cancelado');
    expect(ssot.transitionFinancialStatus).not.toHaveBeenCalled();
  });

  it('cancelar exige motivo válido no facade, sem chamar o SSOT', async () => {
    const result = await OrderService.cancelOrder('order-1', '  abc ', 'actor-1');
    expect(result.data).toBeNull();
    expect(result.error).toContain('motivo');
    expect(ssot.cancelOrder).not.toHaveBeenCalled();
  });

  it('não cancela pedido entregue; já cancelado é idempotente', async () => {
    for (const status of ['delivered', 'completed']) {
      mockCurrentOrder({ status });
      const result = await OrderService.cancelOrder(
        'order-1',
        'motivo operacional válido',
        'actor-1',
      );
      expect(result.data).toBeNull();
      expect(result.error).toContain('não pode ser cancelado');
    }
    mockCurrentOrder({ status: 'cancelled' });
    const again = await OrderService.cancelOrder(
      'order-1',
      'motivo operacional válido',
      'actor-1',
    );
    expect(again.error).toBeNull();
    expect(again.data?.status).toBe('cancelled');
    expect(ssot.cancelOrder).not.toHaveBeenCalled();
  });

  it('erro lançado pelo SSOT no cancelamento vira ServiceResult, não exceção', async () => {
    mockCurrentOrder();
    ssot.cancelOrder.mockRejectedValue(new Error('rpc indisponível'));
    const result = await OrderService.cancelOrder(
      'order-1',
      '  motivo operacional válido  ',
      'actor-1',
    );
    expect(result.data).toBeNull();
    expect(result.error).toContain('rpc indisponível');
    expect(ssot.cancelOrder).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'motivo operacional válido' }),
    );
  });

  it('não ressuscita pedido cancelado/entregue via updateOrderStatus', async () => {
    for (const logistics_status of ['canceled', 'delivered', 'failed']) {
      ssot.getOrderById.mockResolvedValue({
        success: true,
        data: orderRecord(logistics_status),
      } as never);
      const result = await OrderService.updateOrderStatus(
        'order-1',
        'confirmed',
        undefined,
        'actor-1',
      );
      expect(result.data).toBeNull();
      expect(result.error).toContain('Transição de status inválida');
    }
    expect(ssot.transitionLogisticsStatus).not.toHaveBeenCalled();
    expect(ssot.markDelivered).not.toHaveBeenCalled();
    expect(ssot.markPickedUp).not.toHaveBeenCalled();
  });
});
