import { render, screen } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const hookState = {
  orders: [] as unknown[],
  isLoading: false,
  isError: false,
};

vi.mock("../hooks/useBusinessOrders", () => ({
  useBusinessOrders: vi.fn(() => ({
    orders: hookState.orders,
    rawOrders: [],
    isLoading: hookState.isLoading,
    isError: hookState.isError,
    refetch: vi.fn(),
  })),
}));

vi.mock("../hooks/useBusinessOrderDeliveryTracking", () => ({
  useBusinessOrderDeliveryTracking: () => ({
    ride: null,
    hasTracking: false,
    isActive: false,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

import BusinessOrdersScreen from "./BusinessOrdersScreen";
import { useBusinessOrders } from "../hooks/useBusinessOrders";
import type { BusinessOrderListItem } from "@/core/mobility/delivery/services/businessOrderView";

const item = (over: Partial<BusinessOrderListItem> = {}): BusinessOrderListItem => ({
  id: "order-1042abcdef",
  shortId: "order-10",
  createdAt: "2026-12-12T10:00:00.000Z",
  logisticsStatus: "picked_up",
  logisticsLabel: "Coletado pelo motoboy",
  financialStatus: "paid",
  financialLabel: "Pago",
  total: 60,
  itemCount: 2,
  isOpen: true,
  isDelivered: false,
  ...over,
});

function renderPage(business: {
  id: string;
  business_data_id?: string | null;
  name?: string | null;
}) {
  const context = { businessId: business.id, business, publicUrl: null };
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={["/central/empresas/biz-route/pedidos"]}>
        <Routes>
          <Route element={<Outlet context={context} />}>
            <Route
              path="/central/empresas/:businessId/pedidos"
              element={<BusinessOrdersScreen />}
            />
          </Route>
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );
}

describe("BusinessOrdersScreen (onda entregas-5)", () => {
  it("monta o painel com os pedidos e busca pelo business_data_id", () => {
    hookState.orders = [item()];
    hookState.isLoading = false;
    hookState.isError = false;

    renderPage({ id: "profile-1", business_data_id: "biz-data-1", name: "Loja Teste" });

    expect(vi.mocked(useBusinessOrders)).toHaveBeenCalledWith("biz-data-1");
    expect(screen.getByRole("heading", { name: "Pedidos da empresa" })).toBeTruthy();
    expect(screen.getByText("#order-10")).toBeTruthy();
    expect(screen.getAllByText("Coletado pelo motoboy").length).toBeGreaterThanOrEqual(2);
  });

  it("sem business_data_id, busca pelo id da empresa", () => {
    hookState.orders = [];
    renderPage({ id: "biz-9", business_data_id: null, name: "Loja Sem Data" });
    expect(vi.mocked(useBusinessOrders)).toHaveBeenCalledWith("biz-9");
    expect(screen.getByText("Nenhum pedido da empresa ainda.")).toBeTruthy();
  });

  it("erro de leitura aparece em PT no painel", () => {
    hookState.orders = [];
    hookState.isError = true;
    renderPage({ id: "biz-1", name: "Loja Erro" });
    expect(
      screen.getByText(/Não foi possível carregar os pedidos da empresa/),
    ).toBeTruthy();
    hookState.isError = false;
  });

  it("carregando declara o estado no painel", () => {
    hookState.orders = [];
    hookState.isLoading = true;
    renderPage({ id: "biz-1", name: "Loja Lenta" });
    expect(screen.getByText("Carregando pedidos...")).toBeTruthy();
    hookState.isLoading = false;
  });
});
