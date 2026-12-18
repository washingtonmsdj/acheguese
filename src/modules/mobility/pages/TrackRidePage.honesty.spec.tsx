import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useParams: () => ({ token: "tok" }),
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));
vi.mock("@/core/safety/hooks/useRideShare", () => ({
  useSharedRideData: () => mocks.query,
}));
vi.mock("@/modules/mobility/components/MobilityOperationalSeo", () => ({
  MobilityOperationalSeo: () => null,
}));
vi.mock("@/core/mobility/services/mobility.mutations", () => ({
  incrementRideViewCount: vi.fn(),
}));

import TrackRidePage from "./TrackRidePage";

const baseRide = {
  rideId: "ride-1",
  status: "in_progress",
  origin: "Origem A",
  destination: "Destino B",
  driverName: "Motorista",
};

function setQuery(overrides: Record<string, unknown>) {
  mocks.query = {
    data: undefined,
    dataUpdatedAt: Date.now(),
    isLoading: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(async () => ({ data: baseRide, error: null })),
    ...overrides,
  };
}

describe("TrackRidePage honesty (onda 283B mobilidade)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("failed first read is a load error with retry, not an invalid link", () => {
    setQuery({ error: new Error("network") });
    render(<TrackRidePage />);
    expect(screen.getByText("Não foi possível carregar")).toBeTruthy();
    expect(screen.queryByText("Link invalido")).toBeNull();
    expect(screen.getByText("Tentar novamente")).toBeTruthy();
  });

  it("empty answer without error stays the invalid-link state", () => {
    setQuery({ data: null });
    render(<TrackRidePage />);
    expect(screen.getByText("Link invalido")).toBeTruthy();
  });

  it("stale location is labelled with age and never claimed live", () => {
    setQuery({
      data: {
        ...baseRide,
        currentLocation: {
          latitude: -12.97,
          longitude: -38.5,
          timestamp: new Date(Date.now() - 42 * 60_000).toISOString(),
        },
      },
    });
    render(<TrackRidePage />);
    expect(screen.queryByText(/Rastreamento ao vivo/)).toBeNull();
    expect(screen.getByText(/última conhecida/)).toBeTruthy();
    expect(screen.getByText(/há 42 min/)).toBeTruthy();
    expect(screen.getByText(/localização desatualizada/)).toBeTruthy();
  });

  it("active ride without any location does not claim live tracking", () => {
    setQuery({ data: { ...baseRide } });
    render(<TrackRidePage />);
    expect(screen.queryByText(/Rastreamento ao vivo/)).toBeNull();
    expect(screen.getByText(/Ainda sem localização recente/)).toBeTruthy();
  });

  it("fresh location with healthy read may claim live tracking", () => {
    setQuery({
      data: {
        ...baseRide,
        currentLocation: {
          latitude: -12.97,
          longitude: -38.5,
          timestamp: new Date(Date.now() - 20_000).toISOString(),
        },
      },
    });
    render(<TrackRidePage />);
    expect(screen.getByText(/Rastreamento ao vivo/)).toBeTruthy();
  });

  it("failed refresh keeps last reading labelled and toasts error, not success", async () => {
    const refetch = vi.fn(async () => ({
      data: undefined,
      error: new Error("network"),
    }));
    setQuery({
      data: {
        ...baseRide,
        currentLocation: {
          latitude: -12.97,
          longitude: -38.5,
          timestamp: new Date(Date.now() - 20_000).toISOString(),
        },
      },
      error: new Error("network"),
      refetch,
    });
    render(<TrackRidePage />);
    expect(screen.getByText(/última leitura/)).toBeTruthy();
    expect(screen.queryByText(/Rastreamento ao vivo/)).toBeNull();

    fireEvent.click(screen.getAllByRole("button")[0]);
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });
});
