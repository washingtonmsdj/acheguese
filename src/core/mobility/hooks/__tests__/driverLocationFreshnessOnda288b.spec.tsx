import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getCurrentPosition = vi.fn();
const subscribeToPosition = vi.fn();
const realtimeSubscribe = vi.fn();

vi.mock('@/core/routing', () => ({
  routingService: { calculateSimpleETA: vi.fn() },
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
vi.mock('@/core/realtime', () => ({
  realtimeService: {
    subscribe: (...args: unknown[]) => realtimeSubscribe(...args),
  },
}));

import {
  DRIVER_LOCATION_LIVE_MAX_AGE_MS,
  assessDriverLocationFreshness,
  formatDriverLocationAge,
  resolveDriverLocationStatusLabel,
} from '@/core/mobility/hooks/driverLocationFreshness';
import { useDriverLocation } from '@/core/mobility/hooks/useDriverLocation';
import { useRideRealtime } from '@/core/mobility/hooks/useRideRealtime';

const NOW = 1_700_000_000_000;
const iso = (ms: number) => new Date(ms).toISOString();
const positionAt = (ms: number, latitude = -12.98) => ({
  latitude,
  longitude: -38.51,
  accuracy: 10,
  timestamp: iso(ms),
});

describe('driverLocationFreshness (onda288B)', () => {
  it('fresco só dentro do teto; além dele é stale com idade real', () => {
    expect(assessDriverLocationFreshness(iso(NOW - 30_000), NOW)).toEqual({
      state: 'fresh',
      ageMs: 30_000,
    });
    expect(
      assessDriverLocationFreshness(
        iso(NOW - DRIVER_LOCATION_LIVE_MAX_AGE_MS),
        NOW,
      ).state,
    ).toBe('fresh');
    expect(assessDriverLocationFreshness(iso(NOW - 2 * 3_600_000), NOW)).toEqual({
      state: 'stale',
      ageMs: 2 * 3_600_000,
    });
  });

  it('ausente/inválido/futuro absurdo é desconhecido, nunca fresco', () => {
    for (const bad of [null, undefined, '', 'não-é-data', iso(NOW + 3_600_000)]) {
      expect(assessDriverLocationFreshness(bad, NOW)).toEqual({
        state: 'unknown',
        ageMs: null,
      });
    }
    // Skew pequeno de relógio é tolerado e clampado.
    expect(assessDriverLocationFreshness(iso(NOW + 5_000), NOW)).toEqual({
      state: 'fresh',
      ageMs: 0,
    });
  });

  it('idade é rotulada e posição velha/sem evidência nunca vira ao vivo', () => {
    expect(formatDriverLocationAge(2_000)).toBe('agora mesmo');
    expect(formatDriverLocationAge(45_000)).toBe('há 45 s');
    expect(formatDriverLocationAge(5 * 60_000)).toBe('há 5 min');
    expect(formatDriverLocationAge(90 * 60_000)).toBe('há 1 h 30 min');

    const stale = assessDriverLocationFreshness(iso(NOW - 10 * 60_000), NOW);
    expect(
      resolveDriverLocationStatusLabel({
        freshness: stale,
        hasLiveEvidence: true,
        snapshot: false,
      }),
    ).toBe('Posição desatualizada · há 10 min');

    const fresh = assessDriverLocationFreshness(iso(NOW - 10_000), NOW);
    expect(
      resolveDriverLocationStatusLabel({
        freshness: fresh,
        hasLiveEvidence: false,
        snapshot: false,
      }),
    ).toContain('aguardando atualização ao vivo');
    expect(
      resolveDriverLocationStatusLabel({
        freshness: fresh,
        hasLiveEvidence: true,
        snapshot: false,
      }),
    ).toBe('Atualização ao vivo · há 10 s');
    expect(
      resolveDriverLocationStatusLabel({
        freshness: { state: 'unknown', ageMs: null },
        hasLiveEvidence: true,
        snapshot: false,
      }),
    ).toBe('Idade da posição desconhecida');
  });
});

describe('useDriverLocation frescor/live (onda288B)', () => {
  let emitPosition: ((position: ReturnType<typeof positionAt>) => void) | null;

  beforeEach(() => {
    vi.clearAllMocks();
    emitPosition = null;
    subscribeToPosition.mockImplementation(
      (_id: string, callback: typeof emitPosition) => {
        emitPosition = callback;
        return { unsubscribe: vi.fn() };
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('posição inicial velha não é ao vivo e carrega idade stale', async () => {
    getCurrentPosition.mockResolvedValue(positionAt(Date.now() - 10 * 60_000));
    const { result } = renderHook(() => useDriverLocation('driver-1'));
    await waitFor(() => expect(result.current.location).not.toBeNull());
    expect(result.current.hasLiveUpdate).toBe(false);
    expect(result.current.freshness.state).toBe('stale');
    expect(result.current.locationAgeMs).toBeGreaterThan(9 * 60_000);
  });

  it('live exige posição realtime fresca e expira sozinho com o tempo', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    getCurrentPosition.mockResolvedValue(positionAt(NOW - 10 * 60_000));
    const { result } = renderHook(() => useDriverLocation('driver-1'));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.hasLiveUpdate).toBe(false);

    act(() => emitPosition?.(positionAt(NOW)));
    expect(result.current.hasLiveUpdate).toBe(true);
    expect(result.current.freshness.state).toBe('fresh');

    // Sem evento novo, o live cai quando a posição passa do teto.
    act(() => {
      vi.advanceTimersByTime(DRIVER_LOCATION_LIVE_MAX_AGE_MS + 10_000);
    });
    expect(result.current.hasLiveUpdate).toBe(false);
    expect(result.current.freshness.state).toBe('stale');
  });

  it('posição realtime velha ou fora de ordem não afirma live nem move o pin', async () => {
    getCurrentPosition.mockResolvedValue(positionAt(Date.now() - 60_000, -12.9));
    const { result } = renderHook(() => useDriverLocation('driver-1'));
    await waitFor(() => expect(result.current.location).not.toBeNull());

    // Realtime com carimbo de 5 min atrás: recebida, mas não é ao vivo.
    act(() => emitPosition?.(positionAt(Date.now() - 5 * 60_000, -12.8)));
    expect(result.current.location?.latitude).toBe(-12.9);
    expect(result.current.hasLiveUpdate).toBe(false);

    act(() => emitPosition?.(positionAt(Date.now(), -12.7)));
    expect(result.current.hasLiveUpdate).toBe(true);

    // Replay mais antigo que o atual é ignorado por completo.
    act(() => emitPosition?.(positionAt(Date.now() - 30_000, -12.6)));
    expect(result.current.location?.latitude).toBe(-12.7);
  });

  it('refetch sem posição apaga localização e evidência live (ausente ≠ ao vivo)', async () => {
    getCurrentPosition.mockResolvedValue(positionAt(Date.now()));
    const { result } = renderHook(() => useDriverLocation('driver-1'));
    await waitFor(() => expect(result.current.location).not.toBeNull());
    act(() => emitPosition?.(positionAt(Date.now())));
    expect(result.current.hasLiveUpdate).toBe(true);

    getCurrentPosition.mockResolvedValue(null);
    await act(async () => result.current.refetch());
    expect(result.current.location).toBeNull();
    expect(result.current.hasLiveUpdate).toBe(false);
    expect(result.current.freshness.state).toBe('unknown');
  });
});

describe('useRideRealtime conectado só com evidência (onda288B)', () => {
  it('assinatura criada não é conectado; SUBSCRIBED é; erro derruba', () => {
    let onStatusChange: ((status: string) => void) | undefined;
    realtimeSubscribe.mockImplementation(
      (_topic: string, options: { onStatusChange?: typeof onStatusChange }) => {
        onStatusChange = options.onStatusChange;
        return { unsubscribe: vi.fn() };
      },
    );

    const { result, unmount } = renderHook(() =>
      useRideRealtime({ rideId: 'ride-1', userType: 'passenger' }),
    );
    expect(result.current.isConnected).toBe(false);
    expect(result.current.connectionStatus).toBe('CONNECTING');

    act(() => onStatusChange?.('SUBSCRIBED'));
    expect(result.current.isConnected).toBe(true);

    act(() => onStatusChange?.('CHANNEL_ERROR'));
    expect(result.current.isConnected).toBe(false);

    unmount();
  });
});
