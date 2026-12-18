import { describe, expect, it } from 'vitest';
import {
  RIDE_ETA_MAX_AGE_MS,
  driverEtaFromRoutingResponse,
  resolveRideEtaDisplay,
  rideEtaDestinationKey,
  type RideEtaState,
} from '@/core/mobility/hooks/rideEta';

const NOW = 1_700_000_000_000;
const DEST = { destinationLat: -12.97, destinationLon: -38.5 };
const KEY = rideEtaDestinationKey(DEST.destinationLat, DEST.destinationLon);
const ETA = {
  eta_minutes: 7,
  distance_km: 2.4,
  duration_seconds: 420,
  distance_meters: 2400,
};
const ready = (patch: Partial<Extract<RideEtaState, { kind: 'ready' }>> = {}): RideEtaState => ({
  kind: 'ready',
  eta: ETA,
  destinationKey: KEY,
  computedAtMs: NOW,
  originPositionMs: NOW,
  ...patch,
});
const ctx = (patch = {}) => ({ nowMs: NOW, ...DEST, trackingLive: true, ...patch });

describe('rideEta (onda281)', () => {
  it('ETA fresco, do destino exibido e ao vivo é exibível', () => {
    expect(resolveRideEtaDisplay(ready(), ctx())).toEqual({ kind: 'ready', eta: ETA });
  });

  it('ETA expirado (cálculo ou posição) vira stale, não atual', () => {
    expect(
      resolveRideEtaDisplay(ready({ computedAtMs: NOW - RIDE_ETA_MAX_AGE_MS - 1 }), ctx()),
    ).toEqual({ kind: 'stale' });
    expect(
      resolveRideEtaDisplay(ready({ originPositionMs: NOW - RIDE_ETA_MAX_AGE_MS - 1 }), ctx()),
    ).toEqual({ kind: 'stale' });
  });

  it('ETA de outro destino nunca é afirmado para o destino atual', () => {
    expect(
      resolveRideEtaDisplay(ready({ destinationKey: rideEtaDestinationKey(0, 0) }), ctx()),
    ).toEqual({ kind: 'unavailable' });
  });

  it('snapshot/override (trackingLive=false) não exibe ETA como atual', () => {
    expect(resolveRideEtaDisplay(ready(), ctx({ trackingLive: false }))).toEqual({
      kind: 'unavailable',
    });
  });

  it('erro do destino atual é erro (≠ vazio); de outro destino, indisponível', () => {
    const err: RideEtaState = { kind: 'error', destinationKey: KEY, message: 'falhou' };
    expect(resolveRideEtaDisplay(err, ctx())).toEqual({ kind: 'error', message: 'falhou' });
    expect(
      resolveRideEtaDisplay(err, ctx({ destinationLat: 0, destinationLon: 0 })),
    ).toEqual({ kind: 'unavailable' });
    expect(resolveRideEtaDisplay({ kind: 'idle' }, ctx())).toEqual({ kind: 'unavailable' });
    expect(
      resolveRideEtaDisplay({ kind: 'loading', destinationKey: KEY }, ctx()),
    ).toEqual({ kind: 'unavailable' });
  });

  it('resposta de roteamento ausente/inválida não vira ETA inventado', () => {
    expect(driverEtaFromRoutingResponse(null)).toBeNull();
    expect(driverEtaFromRoutingResponse(undefined)).toBeNull();
    expect(driverEtaFromRoutingResponse({ durationSeconds: Number.NaN, distanceMeters: 10 })).toBeNull();
    expect(driverEtaFromRoutingResponse({ durationSeconds: -5, distanceMeters: 10 })).toBeNull();
    expect(driverEtaFromRoutingResponse({ durationSeconds: 420, distanceMeters: Infinity })).toBeNull();
    expect(driverEtaFromRoutingResponse({ durationSeconds: 420, distanceMeters: 2400 })).toEqual(ETA);
  });
});
