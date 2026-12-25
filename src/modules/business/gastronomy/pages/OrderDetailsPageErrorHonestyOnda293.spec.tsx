import { fireEvent, render, screen } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import OrderDetailsPage from './OrderDetailsPage';
import { useOrderDetails } from '../hooks';

vi.mock('../hooks', () => ({
  useOrderDetails: vi.fn(),
}));

vi.mock('../components/orders/OrderStatusBadge', () => ({
  OrderStatusBadge: () => <span>status</span>,
}));

vi.mock('../components/orders/OrderTrackingCard', () => ({
  OrderTrackingCard: () => <div data-testid="order-tracking-card" />,
}));

vi.mock('../components/orders/OrderOperationsPanel', () => ({
  OrderOperationsPanel: () => <div data-testid="order-operations-panel" />,
}));

vi.mock('../components/orders/OrderTrustFeedbackPanel', () => ({
  OrderTrustFeedbackPanel: () => <div data-testid="order-trust-feedback-panel" />,
}));

vi.mock('../components/orders/OrderPublicReviewPanel', () => ({
  OrderPublicReviewPanel: () => <div data-testid="order-public-review-panel" />,
}));

vi.mock('./OrderTrackingSurface', () => ({
  default: () => <div data-testid="order-tracking-surface" />,
}));

const mockedUseOrderDetails = vi.mocked(useOrderDetails);

/**
 * Onda 293A — erro de leitura do pedido nao e "pedido nao encontrado".
 * A pagina ignorava `error`/`refetch` do hook: falha de rede, permissao
 * ou timeline virava "Pedido nao encontrado" sem saida, inclusive na rota
 * publica do cliente logo apos o checkout. Erro precisa ser estado de
 * erro honesto com retry; "nao encontrado" so sem erro e sem pedido.
 */
function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/gastronomia/pedidos/order-1']}>
        <Routes>
          <Route
            path="/gastronomia/pedidos/:orderId"
            element={<OrderDetailsPage />}
          />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );
}

describe('OrderDetailsPage — honestidade de erro (onda 293A)', () => {
  beforeEach(() => {
    mockedUseOrderDetails.mockReset();
  });

  it('erro de leitura mostra estado de erro com retry, nunca "nao encontrado"', () => {
    const refetch = vi.fn();
    mockedUseOrderDetails.mockReturnValue({
      order: undefined,
      isLoading: false,
      isRealtimeConnected: false,
      error: new Error('Falha de rede ao ler o pedido.'),
      refetch,
      updateNotes: vi.fn(),
      isUpdatingNotes: false,
    } as never);

    renderPage();

    expect(
      screen.getByText('Não foi possível carregar o pedido'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Pedido não encontrado')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('sem erro e sem pedido continua "nao encontrado", sem retry de erro', () => {
    mockedUseOrderDetails.mockReturnValue({
      order: undefined,
      isLoading: false,
      isRealtimeConnected: false,
      error: null,
      refetch: vi.fn(),
      updateNotes: vi.fn(),
      isUpdatingNotes: false,
    } as never);

    renderPage();

    expect(screen.getByText('Pedido não encontrado')).toBeInTheDocument();
    expect(
      screen.queryByText('Não foi possível carregar o pedido'),
    ).not.toBeInTheDocument();
  });
});
