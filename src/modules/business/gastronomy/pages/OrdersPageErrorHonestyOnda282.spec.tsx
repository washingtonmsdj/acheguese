import { fireEvent, render, screen } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrdersPage from './OrdersPage';
import { OrderStatsWidget } from '../components/orders/OrderStatsWidget';
import { useOrders, useOrderStats } from '../hooks';

vi.mock('../hooks', () => ({
  useOrders: vi.fn(),
  useOrderStats: vi.fn(),
}));

vi.mock('@/modules/business/dashboard/businessDashboardContext', () => ({
  useBusinessDashboardContext: () => ({ businessId: 'biz-1', businessDataId: 'biz-data-1' }),
}));

vi.mock('../components/orders/OrderCard', () => ({
  OrderCard: ({ order }: { order: { id: string } }) => <div>pedido {order.id}</div>,
}));

const mockedUseOrders = vi.mocked(useOrders);
const mockedUseOrderStats = vi.mocked(useOrderStats);

function ordersResult(overrides: Record<string, unknown> = {}) {
  return {
    orders: undefined,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    createOrder: vi.fn(),
    updateStatus: vi.fn(),
    cancelOrder: vi.fn(),
    isCreating: false,
    isUpdatingStatus: false,
    isCancelling: false,
    isRealtimeConnected: true,
    lastRealtimeEventAt: null,
    ...overrides,
  } as never;
}

function statsResult(overrides: Record<string, unknown> = {}) {
  return {
    stats: undefined,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    totalOrders: 0,
    pendingOrders: 0,
    completedOrders: 0,
    cancelledOrders: 0,
    totalRevenue: 0,
    averageOrderValue: 0,
    ...overrides,
  } as never;
}

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <OrdersPage />
      </MemoryRouter>
    </HelmetProvider>,
  );
}

describe('onda282 pedidos: erro nao e vazio', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseOrderStats.mockReturnValue(statsResult());
  });

  it('falha ao listar pedidos mostra erro com retry, nao "nenhum pedido"', () => {
    const refetch = vi.fn();
    mockedUseOrders.mockReturnValue(
      ordersResult({ error: new Error('network'), refetch }),
    );
    renderPage();

    expect(screen.getByText(/Não foi possível carregar os pedidos/)).toBeTruthy();
    expect(screen.getByText(/não significa que não há pedidos/)).toBeTruthy();
    expect(screen.queryByText('Nenhum pedido encontrado')).toBeNull();
    expect(screen.queryByText(/Aguardando o primeiro pedido/)).toBeNull();
    expect(screen.queryByText('Nenhum cliente encontrado com esse filtro.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('lista vazia provada (sem erro) continua mostrando o estado vazio', () => {
    mockedUseOrders.mockReturnValue(ordersResult({ orders: [] }));
    renderPage();

    expect(screen.getByText('Nenhum pedido encontrado')).toBeTruthy();
    expect(screen.queryByText(/Não foi possível carregar os pedidos/)).toBeNull();
  });

  it('erro de refetch com pedidos em cache mantem a lista e avisa desatualizacao', () => {
    mockedUseOrders.mockReturnValue(
      ordersResult({
        error: new Error('network'),
        orders: [
          {
            id: 'order-1',
            customer_name: 'Cliente',
            customer_phone: '71999999999',
            total: 10,
            created_at: new Date().toISOString(),
            payment_status: 'paid',
          },
        ],
      }),
    );
    renderPage();

    expect(screen.getByText('pedido order-1')).toBeTruthy();
    expect(screen.getByText(/pode estar desatualizada/)).toBeTruthy();
  });

  it('estatisticas com erro nao exibem zeros como numeros reais', () => {
    const refetch = vi.fn();
    mockedUseOrderStats.mockReturnValue(
      statsResult({ error: new Error('network'), refetch }),
    );
    render(<OrderStatsWidget businessId="biz-data-1" />);

    expect(screen.getByText(/números não estão zerados/)).toBeTruthy();
    expect(screen.queryByText('Total')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('estatisticas provadas zeradas continuam exibindo os numeros', () => {
    mockedUseOrderStats.mockReturnValue(
      statsResult({
        stats: {
          total_orders: 0,
          pending_orders: 0,
          completed_orders: 0,
          cancelled_orders: 0,
          total_revenue: 0,
          average_order_value: 0,
        },
      }),
    );
    render(<OrderStatsWidget businessId="biz-data-1" />);

    expect(screen.getByText('Total')).toBeTruthy();
    expect(screen.queryByText(/não estão zerados/)).toBeNull();
  });
});
