import { render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import OrderTrackingSurface from "./OrderTrackingSurface";
import { useOrderTracking } from "../hooks/useOrderTracking";
import type { OrderWithItems } from "../services/OrderService";

vi.mock("../hooks/useOrderTracking", () => ({
  useOrderTracking: vi.fn(),
}));

vi.mock("../components/orders/OrderPublicReviewPanel", () => ({
  OrderPublicReviewPanel: () => <div data-testid="public-review-panel">Avaliar loja</div>,
}));

vi.mock("@/core/mobility/components", () => ({
  RideTrackingMap: () => <div data-testid="ride-tracking-map">Mapa real</div>,
}));

vi.mock("@/core/routing/hooks", () => ({
  useAppUrls: () => ({ messages: "/mensagens" }),
}));

const mockedUseOrderTracking = vi.mocked(useOrderTracking);

const baseOrder = {
  id: "order-303",
  business_id: "business-1",
  merchant_profile_id: "merchant-1",
  customer_id: "customer-1",
  courier_profile_id: null,
  delivery_area_id: null,
  order_number: "0303",
  order_type: "delivery",
  status: "pending",
  customer_name: "Ana Oliveira",
  customer_phone: "71999999999",
  customer_email: null,
  delivery_address: "Rua Exemplo, 120",
  delivery_neighborhood: "Santa Cruz",
  delivery_city: "Salvador",
  delivery_state: "BA",
  delivery_zipcode: "41900-000",
  delivery_complement: null,
  delivery_reference: null,
  delivery_items_subtotal: 49,
  delivery_fee_customer: 7,
  delivery_order_total: 56,
  delivery_courier_cost: null,
  delivery_margin: null,
  subtotal: 49,
  delivery_fee: 7,
  discount: 0,
  total: 56,
  payment_method: "cash",
  payment_status: "not_applicable",
  change_for: null,
  notes: null,
  internal_notes: null,
  estimated_preparation_time: 30,
  estimated_delivery_time: 20,
  scheduled_for: null,
  confirmed_at: null,
  preparing_at: null,
  ready_at: null,
  out_for_delivery_at: null,
  delivered_at: null,
  completed_at: null,
  cancelled_at: null,
  cancellation_reason: null,
  proof_of_delivery: null,
  created_at: "2026-09-11T12:00:00.000Z",
  updated_at: "2026-09-11T12:00:00.000Z",
  items: [],
  status_history: [],
} as unknown as OrderWithItems;

function renderSurface(order: OrderWithItems = baseOrder) {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <OrderTrackingSurface order={order} />
      </MemoryRouter>
    </HelmetProvider>,
  );
}

describe("OrderTrackingSurface honestidade de status (onda 303A)", () => {
  beforeEach(() => {
    mockedUseOrderTracking.mockReturnValue({
      rideRequest: null,
      hasTracking: false,
      isActive: false,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  it("pedido pending não afirma confirmação nem preparo da loja", () => {
    renderSurface();

    expect(screen.getAllByText("Aguardando confirmação da loja").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Seu pedido está em preparo")).toHaveLength(0);
    expect(screen.queryAllByText("A loja já confirmou o pedido.")).toHaveLength(0);
    expect(screen.queryAllByText("A loja já está preparando o seu pedido.")).toHaveLength(0);
  });

  it("pedido confirmed não afirma preparo iniciado", () => {
    renderSurface({ ...baseOrder, status: "confirmed" } as OrderWithItems);

    expect(screen.getAllByText("Pedido confirmado pela loja").length).toBeGreaterThan(0);
    expect(screen.queryAllByText("Seu pedido está em preparo")).toHaveLength(0);
  });

  it("pagamento direto à loja (not_applicable) não é exibido como pago", () => {
    renderSurface({ ...baseOrder, status: "preparing" } as OrderWithItems);

    expect(screen.queryAllByText("Pago diretamente à loja")).toHaveLength(0);
    expect(screen.getAllByText("Pagamento direto à loja").length).toBeGreaterThan(0);
  });
});
