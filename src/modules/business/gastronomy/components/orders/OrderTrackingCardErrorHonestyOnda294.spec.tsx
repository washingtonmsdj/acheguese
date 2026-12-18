import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OrderTrackingCard } from "./OrderTrackingCard";
import { useOrderTracking } from "../../hooks/useOrderTracking";
import type { Order } from "@/modules/business/gastronomy/services/OrderService";

vi.mock("../../hooks/useOrderTracking", () => ({
  useOrderTracking: vi.fn(),
}));

vi.mock("@/core/mobility/components", () => ({
  RideTrackingMap: () => <div data-testid="ride-tracking-map" />,
}));

const mockedUseOrderTracking = vi.mocked(useOrderTracking);
const refetch = vi.fn();

function trackingResult(overrides: Record<string, unknown> = {}) {
  return {
    rideRequest: null,
    hasTracking: false,
    isActive: false,
    isLoading: false,
    error: null,
    refetch,
    ...overrides,
  } as never;
}

const order = { id: "order-1" } as Order;

/**
 * Onda 294A — erro != vazio no card de rastreamento do detalhe do pedido.
 * A 290A fez a leitura do vinculo propagar falha (null = sem entrega
 * vinculada, provado), mas o card ignorava `error`/`isLoading` e afirmava
 * "Entrega manual pela loja" numa falha de rede/RLS e durante a carga.
 */
describe("OrderTrackingCard erro != vazio (onda 294A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falha de leitura nao afirma entrega manual nem ausencia de vinculo", () => {
    mockedUseOrderTracking.mockReturnValue(
      trackingResult({ error: new Error("rls denied") }),
    );

    render(<OrderTrackingCard order={order} />);

    expect(
      screen.getByText(/Nao foi possivel carregar o rastreamento da entrega/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Entrega manual pela loja/i)).toBeNull();
    expect(
      screen.queryByText(/Entrega sem rastreamento vinculado/i),
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("carregamento nao afirma entrega manual antes da prova", () => {
    mockedUseOrderTracking.mockReturnValue(
      trackingResult({ isLoading: true }),
    );

    render(<OrderTrackingCard order={order} />);

    expect(
      screen.getByText(/Carregando rastreamento da entrega/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Entrega manual pela loja/i)).toBeNull();
  });

  it("ausencia provada de vinculo continua exibindo entrega manual", () => {
    mockedUseOrderTracking.mockReturnValue(trackingResult());

    render(<OrderTrackingCard order={order} />);

    expect(screen.getByText(/Entrega manual pela loja/i)).toBeTruthy();
    expect(
      screen.getByText(/Entrega sem rastreamento vinculado/i),
    ).toBeTruthy();
  });

  it("erro de refetch com estado em cache avisa que pode estar desatualizado", () => {
    mockedUseOrderTracking.mockReturnValue(
      trackingResult({
        error: new Error("network"),
        hasTracking: true,
        isActive: true,
        rideRequest: {
          id: "ride-1",
          status: "in_delivery",
          driver_profile_id: null,
          origin_lat: null,
          origin_lng: null,
          destination_lat: null,
          destination_lng: null,
          destination: null,
        },
      }),
    );

    render(<OrderTrackingCard order={order} />);

    expect(screen.getByText(/Em rota de entrega/i)).toBeTruthy();
    expect(screen.getByText(/pode\s+estar desatualizado/i)).toBeTruthy();
    expect(screen.queryByText(/Entrega manual pela loja/i)).toBeNull();
  });
});
