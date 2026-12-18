/**
 * Onda 321B — Mobilidade-1: busca do passageiro fail-closed.
 *
 * Antes: `failed_delivery` caia em `driver_accepted` ("Motorista
 * confirmou!"), `delivered`/estado desconhecido/legado nao resolvido eram
 * ignorados em silencio (tela sem estado ou com "procurando" velho) e a
 * falha da leitura inicial so ia para o log (componente renderizava null).
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getRideById: vi.fn(),
  realtimeOnEvent: null as
    | ((event: { newState?: string; driverProfileId?: string }) => void)
    | null,
}));

vi.mock("@/core/mobility/services/mobility.queries", () => ({
  getRideById: mocks.getRideById,
}));

vi.mock("./useRideRealtime", () => ({
  useRideRealtime: (options: {
    onEvent: (event: { newState?: string; driverProfileId?: string }) => void;
  }) => {
    mocks.realtimeOnEvent = options.onEvent;
  },
}));

import { classifyRideSearchStatus, useRideSearch } from "./useRideSearch";

describe("classifyRideSearchStatus (onda 321B)", () => {
  it("falha de entrega nao vira aceite do motorista", () => {
    expect(classifyRideSearchStatus("failed_delivery")).toEqual({
      status: "failed",
      message: "A entrega falhou.",
    });
  });

  it("delivered transitorio nao afirma conclusao", () => {
    expect(classifyRideSearchStatus("delivered").status).toBe("unknown");
  });

  it("estado ausente, desconhecido ou legado nao resolvido e unknown", () => {
    for (const status of [null, undefined, "", "bogus_state", "driver_arrived"]) {
      expect(classifyRideSearchStatus(status).status).toBe("unknown");
    }
  });

  it("aliases legados deterministicos sao canonicalizados pelo SSOT", () => {
    expect(classifyRideSearchStatus("pending").status).toBe("searching");
    expect(classifyRideSearchStatus("accepted").status).toBe("driver_accepted");
    expect(classifyRideSearchStatus("driver_on_the_way").status).toBe(
      "driver_accepted",
    );
    expect(classifyRideSearchStatus("passenger_on_board").status).toBe(
      "in_progress",
    );
    expect(classifyRideSearchStatus("cancelled").status).toBe("cancelled");
  });

  it("entrega em andamento nao afirma corrida de passageiro iniciada", () => {
    expect(classifyRideSearchStatus("pickup_confirmed")).toEqual({
      status: "in_progress",
      message: "Entrega em andamento.",
    });
    expect(classifyRideSearchStatus("in_delivery").message).toBe(
      "Entrega em andamento.",
    );
  });

  it("estados provados de busca seguem iguais", () => {
    expect(classifyRideSearchStatus("requested").status).toBe("searching");
    expect(classifyRideSearchStatus("searching_driver").status).toBe("searching");
    expect(classifyRideSearchStatus("driver_assigned").status).toBe("driver_found");
    expect(classifyRideSearchStatus("driver_accepted").status).toBe(
      "driver_accepted",
    );
    expect(classifyRideSearchStatus("in_progress").status).toBe("in_progress");
    expect(classifyRideSearchStatus("completed").status).toBe("completed");
    expect(classifyRideSearchStatus("expired").status).toBe("expired");
    expect(classifyRideSearchStatus("failed").status).toBe("failed");
    expect(classifyRideSearchStatus("cancelled_by_passenger").status).toBe(
      "cancelled",
    );
  });
});

describe("useRideSearch (onda 321B)", () => {
  beforeEach(() => {
    mocks.getRideById.mockReset();
    mocks.realtimeOnEvent = null;
  });

  it("leitura inicial nula (erro ou ausencia) vira unknown, nao silencio", async () => {
    mocks.getRideById.mockResolvedValue(null);
    const onStatusChange = vi.fn();
    const { result } = renderHook(() =>
      useRideSearch({ rideId: "ride-1", onStatusChange }),
    );

    await waitFor(() => expect(result.current.searchStatus).not.toBeNull());
    expect(result.current.searchStatus?.status).toBe("unknown");
    expect(result.current.searchStatus?.message).toContain(
      "nao significa que ela foi cancelada",
    );
    expect(result.current.isSearching).toBe(false);
    expect(onStatusChange).toHaveBeenCalledWith(
      expect.objectContaining({ status: "unknown" }),
    );
  });

  it("erro na leitura inicial vira unknown, nao silencio", async () => {
    mocks.getRideById.mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useRideSearch({ rideId: "ride-1" }));

    await waitFor(() => expect(result.current.searchStatus).not.toBeNull());
    expect(result.current.searchStatus?.status).toBe("unknown");
    expect(result.current.isSearching).toBe(false);
  });

  it("estado realtime nao provado substitui o procurando velho", async () => {
    mocks.getRideById.mockResolvedValue({
      status: "searching_driver",
      driver_profile_id: undefined,
    });
    const { result } = renderHook(() => useRideSearch({ rideId: "ride-1" }));

    await waitFor(() =>
      expect(result.current.searchStatus?.status).toBe("searching"),
    );
    expect(result.current.isSearching).toBe(true);

    act(() => {
      mocks.realtimeOnEvent?.({ newState: "bogus_state" });
    });
    expect(result.current.searchStatus?.status).toBe("unknown");
    expect(result.current.isSearching).toBe(false);
  });

  it("failed_delivery inicial e falha, nunca aceite", async () => {
    mocks.getRideById.mockResolvedValue({
      status: "failed_delivery",
      driver_profile_id: "driver-1",
    });
    const { result } = renderHook(() => useRideSearch({ rideId: "ride-1" }));

    await waitFor(() => expect(result.current.searchStatus).not.toBeNull());
    expect(result.current.searchStatus?.status).toBe("failed");
    expect(result.current.isSearching).toBe(false);
  });
});
