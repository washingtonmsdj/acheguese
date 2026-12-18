import { Suspense } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useParams } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { AppRoutes } from "../AppRoutes";

vi.mock("@/core/routing/components/ProtectedRoute", () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

vi.mock("@/modules/business/gastronomy/pages/MyFavoritesPage", () => ({
  default: () => <div>Meus favoritos montados</div>,
}));

vi.mock("@/modules/business/gastronomy/pages/OrderDetailsPage", () => ({
  default: function OrderDetailsMock() {
    const { orderId } = useParams();
    return <div>Pedido montado: {orderId}</div>;
  },
}));

vi.mock("@/app/pages/NordesteRestaurant", () => ({
  default: function NordesteRestaurantMock() {
    const { slug } = useParams();
    return <div>Estabelecimento: {slug}</div>;
  },
}));

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Suspense fallback={null}>
        <AppRoutes />
      </Suspense>
    </MemoryRouter>,
  );
}

describe("rotas de conta da gastronomia (onda 281)", () => {
  it("/gastronomia/favoritos monta favoritos, nao o slug do portal", async () => {
    renderAt("/gastronomia/favoritos");
    expect(
      await screen.findByText("Meus favoritos montados"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Estabelecimento:/)).not.toBeInTheDocument();
  });

  it("/gastronomia/pedidos/:orderId monta o detalhe do pedido do cliente", async () => {
    renderAt("/gastronomia/pedidos/order-123");
    expect(
      await screen.findByText("Pedido montado: order-123"),
    ).toBeInTheDocument();
  });

  it("/gastronomia/:slug continua sendo estabelecimento do portal", async () => {
    renderAt("/gastronomia/restaurante-exemplo");
    expect(
      await screen.findByText("Estabelecimento: restaurante-exemplo"),
    ).toBeInTheDocument();
  });
});
