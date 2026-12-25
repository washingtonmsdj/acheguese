import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({
  mapProps: [] as Array<Record<string, unknown>>,
  pinProps: [] as Array<Record<string, unknown>>,
  driverInfoProps: [] as Array<Record<string, unknown>>,
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/core/routing/hooks/useAppUrls", () => ({
  useAppUrls: () => ({ messages: "/mensagens" }),
}));
vi.mock("@/core/mobility/components/RideTrackingMap", () => ({
  RideTrackingMap: (props: Record<string, unknown>) => {
    captured.mapProps.push(props);
    return <div data-testid="ride-map" />;
  },
}));
vi.mock("../StatusTimeline", () => ({
  StatusTimeline: () => <div data-testid="ride-timeline" />,
}));
vi.mock("./OperationalPinCard", () => ({
  OperationalPinCard: (props: Record<string, unknown>) => {
    captured.pinProps.push(props);
    return <div data-testid="pin-card" />;
  },
}));
vi.mock("./ride-card/DriverInfo", () => ({
  DriverInfo: (props: {
    driver: Record<string, unknown>;
    shouldShowMapOption: boolean;
    showMap: boolean;
    onToggleMap: () => void;
  }) => {
    captured.driverInfoProps.push(props as unknown as Record<string, unknown>);
    return (
      <div>
        <span data-testid="driver-name">{String(props.driver.name)}</span>
        <span data-testid="driver-vehicle">
          {String(props.driver.vehicle_model)}
        </span>
        <span data-testid="driver-plate">
          {String(props.driver.vehicle_plate)}
        </span>
        <span data-testid="driver-avatar">
          {props.driver.avatar_url == null
            ? "sem-avatar"
            : String(props.driver.avatar_url)}
        </span>
        {props.shouldShowMapOption ? (
          <button type="button" onClick={props.onToggleMap}>
            {props.showMap ? "Ocultar localização" : "Ver localização"}
          </button>
        ) : null}
      </div>
    );
  },
}));

import { ActiveRideCard } from "./ActiveRideCard";

function ride(overrides: Record<string, unknown> = {}) {
  return {
    id: "ride-1",
    status: "driver_accepted",
    type: "ride",
    origin: "Origem A",
    destination: "Destino B",
    payment_method: "pix",
    driver_profile_id: "driver-1",
    driver: { id: "driver-1", name: "Ana", vehicle_model: "Onix", vehicle_plate: "ABC1D23" },
    ...overrides,
  } as never;
}

describe("ActiveRideCard estado amarrado a corrida (onda343b)", () => {
  it("timeline e mapa abertos nao vazam para outra corrida nem ressuscitam ao voltar", () => {
    const { rerender } = render(
      <ActiveRideCard ride={ride()} onCancel={() => {}} />,
    );
    fireEvent.click(screen.getByText("Ver progresso da viagem"));
    fireEvent.click(screen.getByText("Ver localização"));
    expect(screen.getByTestId("ride-timeline")).toBeTruthy();
    expect(screen.getByTestId("ride-map")).toBeTruthy();

    rerender(
      <ActiveRideCard
        ride={ride({
          id: "ride-2",
          driver_profile_id: "driver-2",
          driver: { id: "driver-2", name: "Beto" },
        })}
        onCancel={() => {}}
      />,
    );
    expect(screen.queryByTestId("ride-timeline")).toBeNull();
    expect(screen.queryByTestId("ride-map")).toBeNull();
    expect(screen.getByText("Ver localização")).toBeTruthy();

    rerender(<ActiveRideCard ride={ride()} onCancel={() => {}} />);
    expect(screen.queryByTestId("ride-timeline")).toBeNull();
    expect(screen.queryByTestId("ride-map")).toBeNull();
  });

  it("id de motorista so-espacos nao bloqueia o fallback provado nem monta mapa em branco", () => {
    captured.mapProps.length = 0;
    const first = render(
      <ActiveRideCard
        ride={ride({
          driver_profile_id: " driver-9 ",
          driver: { id: "   ", name: "Ana" },
        })}
        onCancel={() => {}}
      />,
    );
    fireEvent.click(screen.getByText("Ver localização"));
    expect(screen.getByTestId("ride-map")).toBeTruthy();
    expect(captured.mapProps.at(-1)?.driverProfileId).toBe("driver-9");
    first.unmount();

    render(
      <ActiveRideCard
        ride={ride({
          driver_profile_id: "  ",
          driver: { id: " ", name: "Ana" },
        })}
        onCancel={() => {}}
      />,
    );
    expect(screen.queryByText("Ver localização")).toBeNull();
    expect(screen.queryByTestId("ride-map")).toBeNull();
  });

  it("corrida sem id provado nao oferece cancelar, mapa nem PIN", () => {
    const onCancel = vi.fn();
    render(
      <ActiveRideCard ride={ride({ id: "   " })} onCancel={onCancel} />,
    );
    expect(screen.queryByText("Cancelar corrida")).toBeNull();
    expect(screen.queryByText("Ver localização")).toBeNull();
    expect(screen.queryByTestId("pin-card")).toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("identidade do motorista so-espacos vira ausencia declarada; valor real e aparado", () => {
    const first = render(
      <ActiveRideCard
        ride={ride({
          driver: {
            id: "driver-1",
            name: "   ",
            vehicle_model: " ",
            vehicle_plate: "  ",
            profile: { avatar_url: "   " },
          },
        })}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByTestId("driver-name").textContent).toBe("Motorista");
    expect(screen.getByTestId("driver-vehicle").textContent).toBe("Veículo");
    expect(screen.getByTestId("driver-plate").textContent).toBe("N/A");
    expect(screen.getByTestId("driver-avatar").textContent).toBe("sem-avatar");
    first.unmount();

    render(
      <ActiveRideCard
        ride={ride({
          driver: {
            id: "driver-1",
            name: " Ana ",
            vehicle_model: " Onix ",
            vehicle_plate: " ABC1D23 ",
            profile: { avatar_url: " https://example.test/a.png " },
          },
        })}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByTestId("driver-name").textContent).toBe("Ana");
    expect(screen.getByTestId("driver-vehicle").textContent).toBe("Onix");
    expect(screen.getByTestId("driver-plate").textContent).toBe("ABC1D23");
    expect(screen.getByTestId("driver-avatar").textContent).toBe(
      "https://example.test/a.png",
    );
  });

  it("controle: corrida valida cancela e monta PIN/mapa com o id provado aparado", () => {
    captured.mapProps.length = 0;
    captured.pinProps.length = 0;
    const onCancel = vi.fn();
    render(
      <ActiveRideCard ride={ride({ id: " ride-7 " })} onCancel={onCancel} />,
    );
    expect(captured.pinProps.at(-1)?.rideId).toBe("ride-7");
    fireEvent.click(screen.getByText("Ver localização"));
    expect(captured.mapProps.at(-1)?.rideId).toBe("ride-7");
    fireEvent.click(screen.getByText("Cancelar corrida"));
    expect(onCancel).toHaveBeenCalledWith("ride-7");
  });
});
