/**
 * rideEta — SSOT da validade do ETA no rastreamento de corrida (onda281).
 *
 * ETA só é afirmado como atual quando TODAS as condições valem:
 * - veio de roteamento autoritativo (nunca estimado localmente);
 * - foi calculado para o destino atualmente exibido;
 * - a posição de origem e o cálculo estão frescos (<= RIDE_ETA_MAX_AGE_MS);
 * - o rastreamento está ao vivo (snapshot/override não exibem ETA atual).
 *
 * Erro de roteamento é estado próprio (`error`), nunca confundido com
 * ausência de ETA (`idle`/`loading`) nem mascarado pelo último ETA válido.
 * ETA expirado vira `stale`, não continua exibido como se fosse atual.
 */

export const RIDE_ETA_MAX_AGE_MS = 90_000;

export interface DriverEtaData {
  eta_minutes: number;
  distance_km: number;
  duration_seconds: number;
  distance_meters: number;
}

export type RideEtaState =
  | { kind: 'idle' }
  | { kind: 'loading'; destinationKey: string }
  | {
      kind: 'ready';
      eta: DriverEtaData;
      destinationKey: string;
      /** Epoch ms em que o roteamento respondeu. */
      computedAtMs: number;
      /** Epoch ms da posição do motorista usada como origem. */
      originPositionMs: number;
    }
  | { kind: 'stale'; destinationKey: string }
  | { kind: 'error'; destinationKey: string; message: string };

export const RIDE_ETA_ERROR_MESSAGE =
  'Não foi possível calcular o tempo estimado agora.';

export function rideEtaDestinationKey(lat: number, lng: number): string {
  return `${lat},${lng}`;
}

export function isValidRideEtaCoordinates(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

const medidaValida = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * Converte a resposta do roteamento em ETA exibível. Resposta ausente ou
 * com medidas inválidas retorna null — quem chama deve registrar `error`,
 * nunca inventar minutos/distância nem reaproveitar o ETA anterior.
 */
export function driverEtaFromRoutingResponse(
  response: { durationSeconds?: unknown; distanceMeters?: unknown } | null | undefined,
): DriverEtaData | null {
  if (!response) return null;
  if (!medidaValida(response.durationSeconds) || !medidaValida(response.distanceMeters)) {
    return null;
  }
  return {
    eta_minutes: Math.round(response.durationSeconds / 60),
    distance_km: Math.round((response.distanceMeters / 1000) * 10) / 10,
    duration_seconds: response.durationSeconds,
    distance_meters: response.distanceMeters,
  };
}

export type RideEtaDisplay =
  | { kind: 'ready'; eta: DriverEtaData }
  | { kind: 'error'; message: string }
  | { kind: 'stale' }
  | { kind: 'unavailable' };

export interface RideEtaDisplayContext {
  nowMs: number;
  destinationLat?: number;
  destinationLon?: number;
  /** false em snapshot ou quando a posição exibida não é a rastreada. */
  trackingLive: boolean;
}

/**
 * Decide o que pode ser exibido agora. ETA de outro destino, expirado ou
 * fora do rastreamento ao vivo nunca é apresentado como atual; erro do
 * destino atual permanece visível como erro (≠ vazio).
 */
export function resolveRideEtaDisplay(
  state: RideEtaState,
  context: RideEtaDisplayContext,
): RideEtaDisplay {
  if (!context.trackingLive) return { kind: 'unavailable' };
  if (
    context.destinationLat == null ||
    context.destinationLon == null ||
    !isValidRideEtaCoordinates(context.destinationLat, context.destinationLon)
  ) {
    return { kind: 'unavailable' };
  }
  const destinationKey = rideEtaDestinationKey(
    context.destinationLat,
    context.destinationLon,
  );

  switch (state.kind) {
    case 'error':
      return state.destinationKey === destinationKey
        ? { kind: 'error', message: state.message }
        : { kind: 'unavailable' };
    case 'stale':
      return state.destinationKey === destinationKey
        ? { kind: 'stale' }
        : { kind: 'unavailable' };
    case 'ready': {
      if (state.destinationKey !== destinationKey) return { kind: 'unavailable' };
      // Tolerância simétrica absorve skew cliente/servidor sem aceitar
      // carimbo absurdamente futuro como posição fresca.
      const dentroDaJanela = (t: number) =>
        Number.isFinite(t) &&
        Math.abs(context.nowMs - t) <= RIDE_ETA_MAX_AGE_MS;
      const fresh =
        dentroDaJanela(state.computedAtMs) &&
        dentroDaJanela(state.originPositionMs);
      return fresh ? { kind: 'ready', eta: state.eta } : { kind: 'stale' };
    }
    default:
      return { kind: 'unavailable' };
  }
}
