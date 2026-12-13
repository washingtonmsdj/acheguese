import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BusinessOrderDeliveryTrackingCard } from "./BusinessOrderDeliveryTrackingCard";
import type { OrderDeliveryLinkRide } from "@/core/mobility/delivery/services/OrderDeliveryLinkReadService";

const ride = (over: Partial<OrderDeliveryLinkRide> = {}): OrderDeliveryLinkRide =>
  ({
    id: "ride-1",
    status: "in_delivery",
    ride_mode: "motoboy",
    driver_profile_id: "driver-1",
    origin: "Loja da empresa",
    destination: "Rua do cliente, 120",
    origin_lat: -12.97,
    origin_lng: -38.5,
    destination_lat: -12.98,
    destination_lng: -38.51,
    proof_of_delivery: null,
    final_price: 12.5,
    suggested_price: 10,
    created_at: "2026-12-12T10:00:00.000Z",
    ...over,
  }) as OrderDeliveryLinkRide;

describe("BusinessOrderDeliveryTrackingCard (onda entregas-3)", () => {
  it("mostra status, rota, motoboy e valor da entrega do pedido", () => {
    render(<BusinessOrderDeliveryTrackingCard ride={ride()} />);
    expect(screen.getByText("Entrega a caminho")).toBeTruthy();
    expect(screen.getByText(/Loja da empresa/)).toBeTruthy();
    expect(screen.getByText(/Rua do cliente, 120/)).toBeTruthy();
    expect(screen.getByText(/Motoboy definido/)).toBeTruthy();
    expect(screen.getByText(/R\$\s?12,50/)).toBeTruthy();
  });

  it("sem entrega vinculada declara o estado, sem inventar entrega", () => {
    render(<BusinessOrderDeliveryTrackingCard ride={null} />);
    expect(
      screen.getByText("Nenhuma entrega vinculada a este pedido ainda."),
    ).toBeTruthy();
  });

  it("status desconhecido aparece como indisponivel e preco sujo some", () => {
    render(
      <BusinessOrderDeliveryTrackingCard
        ride={ride({ status: "em_analise", final_price: -5, suggested_price: null })}
      />,
    );
    expect(screen.getByText("Status da entrega indisponível")).toBeTruthy();
    expect(screen.queryByText(/Valor da entrega/)).toBeNull();
  });

  it("carregando e erro sao estados honestos separados", () => {
    const { rerender } = render(
      <BusinessOrderDeliveryTrackingCard ride={null} isLoading />,
    );
    expect(screen.getByText("Carregando entrega...")).toBeTruthy();
    rerender(<BusinessOrderDeliveryTrackingCard ride={null} isError />);
    expect(
      screen.getByText(/Não foi possível carregar a entrega/),
    ).toBeTruthy();
  });
});
