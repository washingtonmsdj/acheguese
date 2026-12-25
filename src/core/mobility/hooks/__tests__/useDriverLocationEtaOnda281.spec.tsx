import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calculateSimpleETA = vi.fn();
const getCurrentPosition = vi.fn();
const subscribeToPosition = vi.fn(() => ({ unsubscribe: vi.fn() }));

vi.mock('@/core/routing', () => ({
  routingService: { calculateSimpleETA: (...args: unknown[]) => calculateSimpleETA(...args) },
}));
vi.mock('@/core/tracking', () => ({
  trackingService: {
    getCurrentPosition: (...args: unknown[]) => getCurrentPosition(...args),
    subscribeToPosition: (...args: unknown[]) => subscribeToPosition(...args),
  },
}));
vi.mock('@/core/mobility/services/RideTrackingAccessService', () => ({
  RideTrackingAccessService: { getDriverPositionForRide: vi.fn() },
}));

import { useDriverLocation } from '@/core/mobility/hooks/useDriverLocation';
import { RIDE_ETA_MAX_AGE_MS } from '@/core/mobility/hooks/rideEta';

const position = () => ({
  latitude: -12.98,
  longitude: -38.51,
  accuracy: 10,
  timestamp: new Date().toISOString(),
});

async function renderReady() {
  const hook = renderHook(() => useDriverLocation('driver-1'));
  await waitFor(() => expect(hook.result.current.location).not.toBeNull());
  return hook;
}

describe('useDriverLocation ETA (onda281)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    subscribeToPosition.mockReturnValue({ unsubscribe: vi.fn() });
    getCurrentPosition.mockResolvedValue(position());
  });

  it('sucesso do roteamento publica ETA ready ligado ao destino', async () => {
    calculateSimpleETA.mockResolvedValue({ durationSeconds: 420, distanceMeters: 2400 });
    const { result } = await renderReady();
    await act(async () => result.current.calculateETA(-12.97, -38.5));
    expect(result.current.etaState).toMatchObject({
      kind: 'ready',
      destinationKey: '-12.97,-38.5',
      eta: { eta_minutes: 7, distance_km: 2.4 },
    });
  });

  it('erro após sucesso vira error — não mantém ETA stale como atual nem vazio', async () => {
    calculateSimpleETA.mockResolvedValueOnce({ durationSeconds: 420, distanceMeters: 2400 });
    const { result } = await renderReady();
    await act(async () => result.current.calculateETA(-12.97, -38.5));
    expect(result.current.etaState.kind).toBe('ready');

    calculateSimpleETA.mockRejectedValueOnce(new Error('routing down'));
    await act(async () => result.current.calculateETA(-12.97, -38.5));
    expect(result.current.etaState.kind).toBe('error');
  });

  it('resposta inválida do roteamento é error, não ETA inventado', async () => {
    calculateSimpleETA.mockResolvedValue({ durationSeconds: Number.NaN, distanceMeters: -1 });
    const { result } = await renderReady();
    await act(async () => result.current.calculateETA(-12.97, -38.5));
    expect(result.current.etaState.kind).toBe('error');
  });

  it('resposta fora de ordem não sobrescreve o ETA mais recente', async () => {
    let resolveFirst!: (v: unknown) => void;
    calculateSimpleETA
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }))
      .mockResolvedValueOnce({ durationSeconds: 600, distanceMeters: 3000 });
    const { result } = await renderReady();

    let first!: Promise<void>;
    act(() => { first = result.current.calculateETA(-12.9, -38.4); });
    await act(async () => result.current.calculateETA(-12.97, -38.5));
    expect(result.current.etaState).toMatchObject({
      kind: 'ready',
      destinationKey: '-12.97,-38.5',
      eta: { eta_minutes: 10 },
    });

    await act(async () => {
      resolveFirst({ durationSeconds: 60, distanceMeters: 500 });
      await first;
    });
    expect(result.current.etaState).toMatchObject({
      kind: 'ready',
      destinationKey: '-12.97,-38.5',
      eta: { eta_minutes: 10 },
    });
  });

  it('ETA pronto expira para stale sem cálculo novo', async () => {
    vi.useFakeTimers();
    try {
      getCurrentPosition.mockResolvedValue(position());
      calculateSimpleETA.mockResolvedValue({ durationSeconds: 420, distanceMeters: 2400 });
      const { result } = renderHook(() => useDriverLocation('driver-1'));
      await act(async () => { await Promise.resolve(); });
      expect(result.current.location).not.toBeNull();
      await act(async () => result.current.calculateETA(-12.97, -38.5));
      expect(result.current.etaState.kind).toBe('ready');
      act(() => { vi.advanceTimersByTime(RIDE_ETA_MAX_AGE_MS + 1_000); });
      expect(result.current.etaState.kind).toBe('stale');
    } finally {
      vi.useRealTimers();
    }
  });
});
