import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../CanonicalDriverRidesList", () => ({
  CanonicalDriverRidesList: (props: {
    type: string;
    rides: Array<{ id: string }>;
    onAccept?: (id: string) => void;
  }) => (
    <div data-testid={`list-${props.type}`}>
      {props.rides.map((ride) => (
        <span key={ride.id}>{ride.id}</span>
      ))}
      {props.onAccept ? (
        <button type="button" onClick={() => props.onAccept?.("ride-1")}>
          Aceitar Corrida
        </button>
      ) : null}
    </div>
  ),
}));

import { DriverRidesTab } from "../DriverRidesTab";

const available = [{ id: "ride-1", status: "searching_driver" }] as never[];
const accepted = [{ id: "ride-0", status: "driver_accepted" }] as never[];

function renderTab(overrides: Record<string, unknown> = {}) {
  const props = {
    isDriverOnline: true,
    isTracking: true,
    gpsError: null,
    currentDriverId: "driver-1",
    acceptedRides: [],
    availableRides: available,
    loading: false,
    canAcceptRideOffers: true,
    canAcceptDeliveryOffers: false,
    offerModeFilter: "all" as const,
    onOfferModeFilterChange: vi.fn(),
    onToggleOnline: vi.fn(),
    onAcceptRide: vi.fn(),
    onStartPickupRoute: vi.fn(),
    onConfirmBoarding: vi.fn(),
    onStartRide: vi.fn(),
    onCompleteRide: vi.fn(),
    onCancelRide: vi.fn(),
    ...overrides,
  };
  render(<DriverRidesTab {...(props as never)} />);
  return props;
}

describe("DriverRidesTab — aceite só online com perfil provado (onda338b)", () => {
  it("offline: sem aceite, alerta honesto e botão de ficar online", () => {
    const props = renderTab({ isDriverOnline: false });
    expect(screen.queryByRole("button", { name: "Aceitar Corrida" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(/offline/i);
    fireEvent.click(screen.getByRole("button", { name: /ficar online/i }));
    expect(props.onToggleOnline).toHaveBeenCalledTimes(1);
    expect(props.onAcceptRide).not.toHaveBeenCalled();
  });

  it("presença suja ('false' truthy) não prova online", () => {
    renderTab({ isDriverOnline: "false" });
    expect(screen.queryByRole("button", { name: "Aceitar Corrida" })).toBeNull();
  });

  it("online sem perfil provado: sem aceite", () => {
    renderTab({ currentDriverId: "   " });
    expect(screen.queryByRole("button", { name: "Aceitar Corrida" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(/perfil/i);
  });

  it("online com perfil: aceite disponível e dispara", () => {
    const props = renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Aceitar Corrida" }));
    expect(props.onAcceptRide).toHaveBeenCalledWith("ride-1");
  });

  it("erro de GPS é exibido e corrida aceita segue visível offline", () => {
    renderTab({
      isDriverOnline: false,
      gpsError: "GPS indisponível",
      acceptedRides: accepted,
    });
    expect(screen.getByText(/GPS indisponível/)).toBeInTheDocument();
    expect(screen.getByTestId("list-accepted")).toHaveTextContent("ride-0");
  });
});
