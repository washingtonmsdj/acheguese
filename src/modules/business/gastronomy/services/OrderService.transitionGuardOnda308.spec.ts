import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderService } from './OrderService';
import { OrderDeliverySSOTService } from '@/core/mobility/delivery/services/OrderDeliverySSOTService';

vi.mock('@/core/mobility/delivery/services/OrderDeliverySSOTService', () => ({
  OrderDeliverySSOTService: {
    getOrderById: vi.fn(),
    transitionLogisticsStatus: vi.fn(),
    markDelivered: vi.fn(),
    markPickedUp: vi.fn(),
    cancelOrder: vi.fn(),
  },
}));

const ssot = vi.mocked(OrderDeliverySSOTService);

function orderRecord(logisticsStatus: string, fulfillmentMode = 'delivery') {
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
        fulfillment_mode: fulfillmentMode,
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

function mockCurrent(logisticsStatus: string, fulfillmentMode = 'delivery') {
  ssot.getOrderById.mockResolvedValue({
    success: true,
    data: orderRecord(logisticsStatus, fulfillmentMode),
  } as never);
}

function expectNoMutation() {
  expect(ssot.transitionLogisticsStatus).not.toHaveBeenCalled();
  expect(ssot.markDelivered).not.toHaveBeenCalled();
  expect(ssot.markPickedUp).not.toHaveBeenCalled();
  expect(ssot.cancelOrder).not.toHaveBeenCalled();
}

describe('OrderService.updateOrderStatus — guarda de transição (onda 308A)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const ok = { success: true, data: orderRecord('accepted') } as never;
    ssot.transitionLogisticsStatus.mockResolvedValue(ok);
    ssot.markDelivered.mockResolvedValue(ok);
    ssot.markPickedUp.mockResolvedValue(ok);
    ssot.cancelOrder.mockResolvedValue(ok);
  });

  it('rejeita pulo pending -> delivered sem chamar o SSOT', async () => {
    mockCurrent('pending');
    const result = await OrderService.updateOrderStatus('order-1', 'delivered', undefined, 'actor-1');
    expect(result.data).toBeNull();
    expect(result.error).toContain('Transição de status inválida');
    expectNoMutation();
  });

  it('rejeita retrocesso preparing -> confirmed sem chamar o SSOT', async () => {
    mockCurrent('preparing');
    const result = await OrderService.updateOrderStatus('order-1', 'confirmed', undefined, 'actor-1');
    expect(result.error).toContain('Transição de status inválida');
    expectNoMutation();
  });

  it('rejeita ready -> delivered em entrega (precisa sair para entrega antes)', async () => {
    mockCurrent('ready_for_pickup', 'delivery');
    const result = await OrderService.updateOrderStatus('order-1', 'delivered', undefined, 'actor-1');
    expect(result.error).toContain('Transição de status inválida');
    expectNoMutation();
  });

  it('rejeita out_for_delivery em retirada', async () => {
    mockCurrent('ready_for_pickup', 'takeout');
    const result = await OrderService.updateOrderStatus('order-1', 'out_for_delivery', undefined, 'actor-1');
    expect(result.error).toContain('Transição de status inválida');
    expectNoMutation();
  });

  it('rejeita cancelar pedido que já saiu para entrega', async () => {
    mockCurrent('picked_up', 'delivery');
    const result = await OrderService.updateOrderStatus('order-1', 'cancelled', 'motivo', 'actor-1');
    expect(result.error).toContain('Transição de status inválida');
    expectNoMutation();
  });

  it('permite o passo do painel: pending -> confirmed', async () => {
    mockCurrent('pending');
    const result = await OrderService.updateOrderStatus('order-1', 'confirmed', undefined, 'actor-1');
    expect(result.error).toBeNull();
    expect(ssot.transitionLogisticsStatus).toHaveBeenCalledWith(
      expect.objectContaining({ order_id: 'order-1', to_status: 'accepted' }),
    );
  });

  it('permite ready -> delivered em retirada (marcar retirado do painel)', async () => {
    mockCurrent('ready_for_pickup', 'takeout');
    const result = await OrderService.updateOrderStatus('order-1', 'delivered', undefined, 'actor-1');
    expect(result.error).toBeNull();
    expect(ssot.markDelivered).toHaveBeenCalledWith(
      expect.objectContaining({ order_id: 'order-1' }),
    );
  });

  it('permite ready -> out_for_delivery em entrega', async () => {
    mockCurrent('ready_for_pickup', 'delivery');
    const result = await OrderService.updateOrderStatus('order-1', 'out_for_delivery', undefined, 'actor-1');
    expect(result.error).toBeNull();
    expect(ssot.markPickedUp).toHaveBeenCalledWith(
      expect.objectContaining({ order_id: 'order-1' }),
    );
  });
});
