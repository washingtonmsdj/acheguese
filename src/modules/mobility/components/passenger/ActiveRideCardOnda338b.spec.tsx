import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/core/routing/hooks/useAppUrls", () => ({
  useAppUrls: () => ({ messages: "/mensagens" }),
}));
vi.mock("../RideTrackingMap", () => ({ RideTrackingMap: () => null }));
vi.mock("../StatusTimeline", () => ({ StatusTimeline: () => null }));
vi.mock("./OperationalPinCard", () => ({ OperationalPinCard: () => null }));
vi.mock("./ride-card/DriverInfo", () => ({ DriverInfo: () => null }));

import { ActiveRideCard } from "./ActiveRideCard";

function renderRide(rideMode: unknown, type: unknown) {
  return render(
    <ActiveRideCard
      ride={
        {
          id: "ride-1",
          status: "requested",
          ride_mode: rideMode,
          type,
          origin: "Origem A",
          destination: "Destino B",
          payment_method: "pix",
        } as never
      }
      onCancel={() => {}}
    />,
  );
}

describe("ActiveRideCard tipo da solicitacao fail-closed (onda338b)", () => {
  it("modo desconhecido nao vira Viagem inventada", () => {
    const { container } = renderRide(null, null);
    expect(container.textContent).not.toContain("Viagem");
    expect(container.textContent).not.toContain("Entrega");
    expect(screen.getByText("Cancelar solicitação")).toBeTruthy();
  });

  it("ride_mode motoboy (SSOT) vence type divergente", () => {
    renderRide("motoboy", "ride");
    expect(screen.getAllByText("Entrega").length).toBeGreaterThan(0);
    expect(screen.getByText("Cancelar entrega")).toBeTruthy();
  });

  it("ride_mode ride (SSOT) vence type divergente", () => {
    renderRide("ride", "delivery");
    expect(screen.getByText("Viagem")).toBeTruthy();
    expect(screen.getByText("Cancelar corrida")).toBeTruthy();
  });

  it("alias type so classifica sem ride_mode; ride_mode fora do contrato e neutro", () => {
    const first = renderRide(null, "entrega");
    expect(screen.getAllByText("Entrega").length).toBeGreaterThan(0);
    first.unmount();

    const second = renderRide("desconhecido", "delivery");
    expect(second.container.textContent).not.toContain("Entrega");
    expect(second.container.textContent).not.toContain("Viagem");
    expect(screen.getByText("Cancelar solicitação")).toBeTruthy();
  });
});
