import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getStatus = vi.fn();
const getDriverData = vi.fn();

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    profiles: [{ profileType: "driver", id: "profile-1", displayName: "Ana" }],
  }),
}));

vi.mock("@/core/auth/hooks/useIsAdmin", () => ({
  useIsAdmin: () => ({ isAdmin: false }),
}));

vi.mock("@/core/mobility/services/DriverAvailabilityService", () => ({
  DriverAvailabilityService: {
    getStatus: (...args: unknown[]) => getStatus(...args),
  },
}));

vi.mock("@/core/mobility/services/MobilityRpcService", () => ({
  MobilityRpcService: { ensureAdminDriverProfile: vi.fn() },
}));

vi.mock("@/core/mobility/services/runtime", () => ({
  mobilityService: {
    getDriverData: (...args: unknown[]) => getDriverData(...args),
  },
}));

import { useDriverProfileIdentity } from "@/core/mobility/hooks/useDriverProfileIdentity";
import { DriverOperationalSnapshotCard } from "../DriverOperationalSnapshotCard";

const baseRecord = {
  profile_id: "profile-1",
  is_online: null,
  is_available: null,
  is_verified: null,
  rating: null,
  total_rides: null,
  total_rides_completed: null,
  total_rides_cancelled: null,
  acceptance_rate: null,
  cancellation_rate: null,
  vehicle_model: null,
  vehicle_plate: null,
  vehicle_year: null,
  vehicle_color: null,
};

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function renderIdentity() {
  const { result } = renderHook(
    () => useDriverProfileIdentity({ queryScope: "onda334b" }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.driverData).not.toBeUndefined());
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  return result;
}

describe("onda334b mobilidade2 — presença desconhecida não vira offline", () => {
  beforeEach(() => {
    getStatus.mockReset();
    getDriverData.mockReset();
    getDriverData.mockResolvedValue({ ...baseRecord });
  });

  it("getStatus null (erro/ausência) mantém is_online/is_available desconhecidos", async () => {
    getStatus.mockResolvedValue(null);
    const result = await renderIdentity();
    expect(result.current.driverData?.is_online).toBeNull();
    expect(result.current.driverData?.is_available).toBeNull();
  });

  it("presença provada é preservada", async () => {
    getStatus.mockResolvedValue({
      isOnline: true,
      isAvailable: false,
      lastLocationUpdate: "2026-12-18T12:00:00.000Z",
    });
    const result = await renderIdentity();
    expect(result.current.driverData?.is_online).toBe(true);
    expect(result.current.driverData?.is_available).toBe(false);
  });

  it("presença fora do contrato não vira booleano", async () => {
    getStatus.mockResolvedValue({
      isOnline: "false",
      isAvailable: "true",
      lastLocationUpdate: 123,
    });
    const result = await renderIdentity();
    expect(result.current.driverData?.is_online).toBeNull();
    expect(result.current.driverData?.is_available).toBeNull();
    expect(
      (result.current.driverData as Record<string, unknown>)
        ?.last_location_update,
    ).toBeNull();
  });

  it("cartão com presença desconhecida não afirma Offline/Indisponível", () => {
    render(
      <DriverOperationalSnapshotCard
        driverDisplayName="Ana"
        driverSnapshot={{ ...baseRecord } as never}
      />,
    );
    expect(screen.getByText("Presença não informada")).toBeTruthy();
    expect(screen.getByText("Disponibilidade não informada")).toBeTruthy();
    expect(screen.queryByText("Offline")).toBeNull();
    expect(screen.queryByText("Indisponível")).toBeNull();
    expect(screen.queryByText("Verificado")).toBeNull();
    expect(screen.getAllByText("Não informado").length).toBe(6);
  });

  it("cartão afirma valores provados, inclusive zero", () => {
    render(
      <DriverOperationalSnapshotCard
        driverDisplayName="Ana"
        driverSnapshot={
          {
            ...baseRecord,
            is_online: true,
            is_available: true,
            is_verified: true,
            rating: 0,
            total_rides: 0,
            total_rides_completed: 0,
            total_rides_cancelled: 0,
            acceptance_rate: 0,
            cancellation_rate: 0,
          } as never
        }
      />,
    );
    expect(screen.getByText("Online")).toBeTruthy();
    expect(screen.getByText("Disponível")).toBeTruthy();
    expect(screen.getByText("Verificado")).toBeTruthy();
    expect(screen.getByText("0.0")).toBeTruthy();
    expect(screen.getAllByText("0").length).toBe(3);
    expect(screen.getAllByText("0%").length).toBe(2);
  });

  it("cartão rejeita valores fora do contrato", () => {
    render(
      <DriverOperationalSnapshotCard
        driverDisplayName="Ana"
        driverSnapshot={
          {
            ...baseRecord,
            is_online: "false",
            is_available: "true",
            is_verified: "true",
            rating: 9.9,
            total_rides: -1,
            total_rides_completed: 2.5,
            total_rides_cancelled: Number.NaN,
            acceptance_rate: 150,
            cancellation_rate: -5,
          } as never
        }
      />,
    );
    expect(screen.getByText("Presença não informada")).toBeTruthy();
    expect(screen.queryByText("Verificado")).toBeNull();
    expect(screen.queryByText(/NaN|9\.9|150%|-1/)).toBeNull();
    expect(screen.getAllByText("Não informado").length).toBe(6);
  });

  it("contagens inconsistentes (concluídas+canceladas > total) não são afirmadas", () => {
    render(
      <DriverOperationalSnapshotCard
        driverDisplayName="Ana"
        driverSnapshot={
          {
            ...baseRecord,
            total_rides: 2,
            total_rides_completed: 2,
            total_rides_cancelled: 1,
          } as never
        }
      />,
    );
    expect(screen.queryByText("2")).toBeNull();
    expect(screen.queryByText("1")).toBeNull();
  });

  it("snapshot ausente e nome em branco não quebram nem inventam", () => {
    const { rerender } = render(
      <DriverOperationalSnapshotCard
        driverDisplayName="   "
        driverSnapshot={{ ...baseRecord } as never}
      />,
    );
    expect(screen.getByText("Perfil operacional")).toBeTruthy();
    rerender(
      <DriverOperationalSnapshotCard
        driverDisplayName="Ana"
        driverSnapshot={null as never}
      />,
    );
    expect(screen.getByText("Dados operacionais indisponíveis")).toBeTruthy();
  });
});
