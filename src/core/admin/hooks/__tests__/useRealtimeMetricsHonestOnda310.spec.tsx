import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RealtimeMetrics } from "@/core/admin/services/types";

const getRealtimeMetricsMock = vi.fn();
const subscribeToMetricsMock = vi.fn();
const unsubscribeMock = vi.fn();
let pollCallback: (() => void) | null = null;

vi.mock("@/core/admin/services/admin.queries", () => ({
  getRealtimeMetrics: () => getRealtimeMetricsMock(),
  subscribeToMetrics: (callback: () => void) => {
    pollCallback = callback;
    subscribeToMetricsMock(callback);
    return unsubscribeMock;
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { useRealtimeMetrics } from "../useRealtimeMetrics";

function metricsFixture(driversOnline: number): RealtimeMetrics {
  return {
    driversOnline,
    driversTotal: 10,
    driversVerified: 8,
    driversPending: 2,
    ridesActive: 3,
    ridesPending: 1,
    ridesToday: 20,
    ridesCompleted: 15,
    completedValueToday: 300,
    completedValueWeek: 1500,
    completedValueMonth: 6000,
    avgResponseTime: 5,
    avgRating: 4.8,
    completionRate: 75,
    lastUpdate: "2026-12-18T08:00:00.000Z",
    systemHealth: "healthy",
  };
}

function snapshot(driversOnline: number) {
  return {
    metrics: metricsFixture(driversOnline),
    activeRides: [],
    onlineDrivers: [],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useRealtimeMetrics (onda 310A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pollCallback = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("não nasce conectado: isConnected só após leitura confirmada, com polling único", async () => {
    vi.useFakeTimers();
    const first = deferred<ReturnType<typeof snapshot>>();
    getRealtimeMetricsMock.mockReturnValueOnce(first.promise);

    const { result } = renderHook(() => useRealtimeMetrics());

    expect(result.current.isConnected).toBe(false);
    expect(result.current.loading).toBe(true);
    expect(subscribeToMetricsMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.resolve(snapshot(4));
    });
    expect(result.current.isConnected).toBe(true);
    expect(result.current.metrics?.driversOnline).toBe(4);
    expect(result.current.loading).toBe(false);

    // Sem um segundo setInterval no hook: avançar 30s não dispara leitura
    // por conta própria — quem agenda é subscribeToMetrics (polling).
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(getRealtimeMetricsMock).toHaveBeenCalledTimes(1);

    // O callback do polling dispara exatamente uma leitura.
    getRealtimeMetricsMock.mockResolvedValueOnce(snapshot(5));
    await act(async () => {
      pollCallback?.();
    });
    expect(getRealtimeMetricsMock).toHaveBeenCalledTimes(2);
    expect(result.current.metrics?.driversOnline).toBe(5);
  });

  it("resposta velha não sobrescreve métrica nova nem apaga sucesso com erro tardio", async () => {
    const stale = deferred<ReturnType<typeof snapshot>>();
    const fresh = deferred<ReturnType<typeof snapshot>>();
    getRealtimeMetricsMock
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(fresh.promise);

    const { result } = renderHook(() => useRealtimeMetrics());

    let refetchPromise!: Promise<void>;
    act(() => {
      refetchPromise = result.current.refetch();
    });

    await act(async () => {
      fresh.resolve(snapshot(9));
      await refetchPromise;
    });
    expect(result.current.metrics?.driversOnline).toBe(9);
    expect(result.current.isConnected).toBe(true);

    await act(async () => {
      stale.reject(new Error("leitura velha falhou"));
    });
    expect(result.current.metrics?.driversOnline).toBe(9);
    expect(result.current.error).toBeNull();
    expect(result.current.isConnected).toBe(true);
    expect(result.current.loading).toBe(false);
  });

  it("falha marca desconectado, preserva métrica confirmada e retry não apaga o erro antes do sucesso", async () => {
    getRealtimeMetricsMock.mockResolvedValueOnce(snapshot(4));
    const { result } = renderHook(() => useRealtimeMetrics());
    await waitFor(() => expect(result.current.isConnected).toBe(true));

    getRealtimeMetricsMock.mockRejectedValueOnce(new Error("rede caiu"));
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error?.message).toBe("rede caiu");
    expect(result.current.isConnected).toBe(false);
    expect(result.current.metrics?.driversOnline).toBe(4);

    const retry = deferred<ReturnType<typeof snapshot>>();
    getRealtimeMetricsMock.mockReturnValueOnce(retry.promise);
    let retryPromise!: Promise<void>;
    act(() => {
      retryPromise = result.current.refetch();
    });
    // Durante o retry o erro continua visível (nada de tela em branco).
    expect(result.current.error?.message).toBe("rede caiu");

    await act(async () => {
      retry.resolve(snapshot(6));
      await retryPromise;
    });
    expect(result.current.error).toBeNull();
    expect(result.current.isConnected).toBe(true);
    expect(result.current.metrics?.driversOnline).toBe(6);
  });

  it("erro inicial não-Error vira Error e nunca finge conexão", async () => {
    getRealtimeMetricsMock.mockRejectedValueOnce("boom");
    const { result } = renderHook(() => useRealtimeMetrics());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.metrics).toBeNull();
    expect(result.current.isConnected).toBe(false);
  });

  it("unmount cancela o polling e invalida leitura em voo", async () => {
    const pending = deferred<ReturnType<typeof snapshot>>();
    getRealtimeMetricsMock.mockReturnValueOnce(pending.promise);

    const { unmount } = renderHook(() => useRealtimeMetrics());
    unmount();
    expect(unsubscribeMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(snapshot(1));
    });
  });
});
