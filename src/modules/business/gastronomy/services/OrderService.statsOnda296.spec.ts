import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderService, type Order } from './OrderService';

vi.mock('@/core/mobility/delivery/services/OrderDeliverySSOTService', () => ({
  OrderDeliverySSOTService: {},
}));

vi.mock('@/core/mobility/delivery/services/OrderDeliveryLinkReadService', () => ({
  OrderDeliveryLinkReadService: {},
}));

function order(status: Order['status'], total: number): Order {
  return { status, total } as Order;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OrderService.getOrderStats (onda 296)', () => {
  it('ticket medio usa so concluidos: cancelado nao infla dinheiro', async () => {
    vi.spyOn(OrderService, 'listOrders').mockResolvedValue({
      data: [
        order('delivered', 100),
        order('completed', 50),
        order('cancelled', 1000),
        order('pending', 300),
      ],
      error: null,
    });

    const result = await OrderService.getOrderStats('biz-1');

    expect(result.error).toBeNull();
    expect(result.data?.total_revenue).toBe(150);
    // (100+50)/2 concluidos; nunca (100+50+1000+300)/4.
    expect(result.data?.average_order_value).toBe(75);
  });

  it('pendentes = fila operacional nao-terminal, nao so status pending', async () => {
    vi.spyOn(OrderService, 'listOrders').mockResolvedValue({
      data: [
        order('pending', 10),
        order('confirmed', 10),
        order('preparing', 10),
        order('ready', 10),
        order('out_for_delivery', 10),
        order('delivered', 10),
        order('cancelled', 10),
      ],
      error: null,
    });

    const result = await OrderService.getOrderStats('biz-1');

    expect(result.data?.total_orders).toBe(7);
    expect(result.data?.pending_orders).toBe(5);
    expect(result.data?.completed_orders).toBe(1);
    expect(result.data?.cancelled_orders).toBe(1);
    // Particao fecha: total = pendentes + concluidos + cancelados.
    expect(
      (result.data?.pending_orders ?? 0) +
        (result.data?.completed_orders ?? 0) +
        (result.data?.cancelled_orders ?? 0),
    ).toBe(result.data?.total_orders);
  });

  it('sem concluidos, ticket medio e 0 mesmo com cancelados', async () => {
    vi.spyOn(OrderService, 'listOrders').mockResolvedValue({
      data: [order('cancelled', 500)],
      error: null,
    });

    const result = await OrderService.getOrderStats('biz-1');

    expect(result.data?.total_revenue).toBe(0);
    expect(result.data?.average_order_value).toBe(0);
  });
});
