import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const goOnline = vi.fn();
const goOffline = vi.fn();
const setAvailable = vi.fn();
const pauseAvailable = vi.fn();
const getCurrentLocation = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();
const toastWarning = vi.fn();

vi.mock("@/core/mobility/services/DriverAvailabilityService", () => ({
  DriverAvailabilityService: {
    goOnline: (...args: unknown[]) => goOnline(...args),
    goOffline: (...args: unknown[]) => goOffline(...args),
    setAvailable: (...args: unknown[]) => setAvailable(...args),
    pauseAvailable: (...args: unknown[]) => pauseAvailable(...args),
  },
}));

vi.mock("@/shared/services/GeolocationService", () => ({
  GeolocationService: {
    getCurrentLocation: (...args: unknown[]) => getCurrentLocation(...args),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => toastError(...args),
    success: (...args: unknown[]) => toastSuccess(...args),
    warning: (...args: unknown[]) => toastWarning(...args),
  },
}));

import { useDriverOperationalStatus } from "../useDriverOperationalStatus";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const ok = { success: true };

describe("useDriverOperationalStatus — uma transição de presença por vez (onda323b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentLocation.mockResolvedValue({
      coords: { latitude: -12.97, longitude: -38.5 },
    });
    goOnline.mockResolvedValue(ok);
    goOffline.mockResolvedValue(ok);
    setAvailable.mockResolvedValue(ok);
    pauseAvailable.mockResolvedValue(ok);
  });

  it("clique duplo em ficar offline dispara uma única transição", async () => {
    const gate = deferred<typeof ok>();
    goOffline.mockReturnValue(gate.promise);
    const { result } = renderHook(() =>
      useDriverOperationalStatus({
        driverProfileId: "driver-1",
        isOnline: true,
        isAvailable: true,
      }),
    );

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.toggleDriverOnline();
      second = result.current.toggleDriverOnline();
    });
    expect(goOffline).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve(ok);
      await Promise.all([first, second]);
    });
    expect(goOffline).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("alternar disponibilidade durante o online/GPS não corre em paralelo", async () => {
    const gate = deferred<{ coords: { latitude: number; longitude: number } }>();
    getCurrentLocation.mockReturnValue(gate.promise);
    const { result } = renderHook(() =>
      useDriverOperationalStatus({
        driverProfileId: "driver-1",
        isOnline: false,
        isAvailable: false,
      }),
    );

    let online!: Promise<void>;
    act(() => {
      online = result.current.toggleDriverOnline("ride");
    });
    // goOnline já resolveu; a transição está esperando o GPS.
    await act(async () => {
      await Promise.resolve();
    });
    // Sem await: na base sem trava, a segunda chamada ficaria presa no GPS.
    let concurrent!: Promise<void>;
    act(() => {
      concurrent = Promise.all([
        result.current.toggleTracking("ride"),
        result.current.toggleDriverOnline("ride"),
      ]).then(() => undefined);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(goOnline).toHaveBeenCalledTimes(1);
    expect(pauseAvailable).not.toHaveBeenCalled();
    expect(setAvailable).not.toHaveBeenCalled();

    await act(async () => {
      gate.resolve({ coords: { latitude: -12.97, longitude: -38.5 } });
      await Promise.all([online, concurrent]);
    });
    expect(setAvailable).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith("Motorista online e disponível");
  });

  it("trava libera ao concluir: alternar de novo funciona", async () => {
    const { result, rerender } = renderHook(
      ({ isOnline }: { isOnline: boolean }) =>
        useDriverOperationalStatus({
          driverProfileId: "driver-1",
          isOnline,
          isAvailable: isOnline,
        }),
      { initialProps: { isOnline: true } },
    );

    await act(async () => {
      await result.current.toggleDriverOnline();
    });
    expect(goOffline).toHaveBeenCalledTimes(1);

    rerender({ isOnline: false });
    await act(async () => {
      await result.current.toggleDriverOnline("motoboy");
    });
    expect(goOnline).toHaveBeenCalledTimes(1);
    expect(setAvailable).toHaveBeenCalledTimes(1);
  });

  it("falha libera a trava: tentar de novo chama o serviço outra vez", async () => {
    goOffline
      .mockResolvedValueOnce({ success: false, error: "rede caiu" })
      .mockResolvedValueOnce(ok);
    const { result } = renderHook(() =>
      useDriverOperationalStatus({
        driverProfileId: "driver-1",
        isOnline: true,
        isAvailable: false,
      }),
    );

    await act(async () => {
      await result.current.toggleDriverOnline();
    });
    expect(toastError).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.toggleDriverOnline();
    });
    expect(goOffline).toHaveBeenCalledTimes(2);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("perfil em branco não chama o serviço nem afirma sucesso", async () => {
    const { result } = renderHook(() =>
      useDriverOperationalStatus({
        driverProfileId: "   ",
        isOnline: false,
        isAvailable: false,
      }),
    );

    await act(async () => {
      await result.current.toggleDriverOnline();
      await result.current.toggleTracking();
    });
    expect(goOnline).not.toHaveBeenCalled();
    expect(goOffline).not.toHaveBeenCalled();
    expect(setAvailable).not.toHaveBeenCalled();
    expect(pauseAvailable).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(2);
  });
});
