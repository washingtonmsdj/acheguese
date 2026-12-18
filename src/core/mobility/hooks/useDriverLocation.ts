/**
 * useDriverLocation - Hook para rastreio de localização de motorista
 *
 * Driver self-observation continues through core/tracking. Passenger ride
 * tracking is ride-scoped and must be authorized by Postgres before a generic
 * realtime subscription is opened.
 */
import { logger } from '@/shared/utils/logger';
import { useState, useEffect, useCallback, useRef } from "react";
import { routingService } from '@/core/routing';
import { trackingService } from '@/core/tracking';
import type { TrackingPosition } from '@/core/tracking';
import { RideTrackingAccessService } from '@/core/mobility/services/RideTrackingAccessService';
import {
  RIDE_ETA_ERROR_MESSAGE,
  RIDE_ETA_MAX_AGE_MS,
  driverEtaFromRoutingResponse,
  isValidRideEtaCoordinates,
  rideEtaDestinationKey,
  type RideEtaState,
} from '@/core/mobility/hooks/rideEta';
import {
  assessDriverLocationFreshness,
  type DriverLocationFreshness,
} from '@/core/mobility/hooks/driverLocationFreshness';

export type { DriverEtaData, RideEtaState } from '@/core/mobility/hooks/rideEta';

export interface DriverLocationData {
  latitude: number;
  longitude: number;
  heading: number;
  speed: number;
  accuracy: number;
  updated_at: string;
  timestamp: string;
}

function toDriverLocation(position: TrackingPosition): DriverLocationData {
  return {
    latitude: position.latitude,
    longitude: position.longitude,
    heading: position.heading ?? 0,
    speed: position.speed ?? 0,
    accuracy: position.accuracy,
    updated_at: position.timestamp as string,
    timestamp: position.timestamp as string,
  };
}

export function useDriverLocation(
  params:
    | string
    | {
        driverProfileId: string;
        rideId?: string;
        enabled?: boolean;
        subscribe?: boolean;
      },
) {
  const driverProfileId =
    typeof params === "string" ? params : params.driverProfileId;
  const rideId = typeof params === "string" ? undefined : params.rideId;
  const enabled = typeof params === "string" ? true : (params.enabled ?? true);
  const subscribe = typeof params === "string" ? true : (params.subscribe ?? true);

  const [location, setLocation] = useState<DriverLocationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [etaState, setEtaState] = useState<RideEtaState>({ kind: 'idle' });
  // Só a requisição de ETA mais recente pode publicar resultado: resposta
  // fora de ordem (posição/destino antigos) nunca sobrescreve a atual.
  const etaRequestRef = useRef(0);
  const resetEta = useCallback(() => {
    etaRequestRef.current += 1;
    setEtaState({ kind: 'idle' });
  }, []);
  // Evidência live = carimbo da última posição recebida via realtime.
  // `hasLiveUpdate` é derivado do frescor dela (onda288B): expira sozinho
  // quando a posição envelhece, em vez de ficar `true` para sempre após o
  // primeiro evento. Assinatura criada/canal conectado não é evidência.
  const [lastLivePositionTimestamp, setLastLivePositionTimestamp] =
    useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const locationTimestampRef = useRef<string | null>(null);

  const applyLocation = useCallback((next: DriverLocationData | null) => {
    locationTimestampRef.current = next?.timestamp ?? null;
    setLocation(next);
    setNowMs(Date.now());
  }, []);

  const freshness: DriverLocationFreshness = location
    ? assessDriverLocationFreshness(location.timestamp, nowMs)
    : { state: 'unknown', ageMs: null };
  const hasLiveUpdate =
    lastLivePositionTimestamp !== null &&
    assessDriverLocationFreshness(lastLivePositionTimestamp, nowMs).state ===
      'fresh' &&
    freshness.state === 'fresh';

  // O relógio anda mesmo sem evento novo: idade/frescor precisam expirar
  // na tela, não só quando outra posição chega.
  useEffect(() => {
    if (!enabled || !driverProfileId) return;
    const timer = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, [driverProfileId, enabled]);

  useEffect(() => {
    if (!driverProfileId || !enabled) {
      resetEta();
      setLoading(false);
      setLastLivePositionTimestamp(null);
      applyLocation(null);
      return;
    }

    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    const init = async () => {
      resetEta();
      setLoading(true);
      setError(null);
      setLastLivePositionTimestamp(null);
      // Troca de motorista/corrida nunca exibe a posição do escopo anterior.
      applyLocation(null);

      let initialPosition: TrackingPosition | null = null;

      if (rideId) {
        const access = await RideTrackingAccessService.getDriverPositionForRide(rideId);
        if (!active) return;

        if (!access.success || !access.data) {
          resetEta();
          applyLocation(null);
          setError("Não foi possível autorizar o rastreamento desta corrida.");
          setLoading(false);
          return;
        }

        if (
          !access.data.trackingAllowed ||
          access.data.driverProfileId !== driverProfileId
        ) {
          resetEta();
          applyLocation(null);
          setLoading(false);
          return;
        }

        initialPosition = access.data.position;
      } else {
        // Generic driver lookup is reserved for driver-self/operational callers.
        initialPosition = await trackingService.getCurrentPosition(
          driverProfileId,
          'driver',
        );
        if (!active) return;
      }

      applyLocation(initialPosition ? toDriverLocation(initialPosition) : null);

      // Postgres Realtime remains a second security layer: driver_locations RLS
      // filters every row delivered to this authenticated subscription. For a
      // passenger ride we only open it after the ride-scoped authorization above.
      if (!subscribe) {
        setLoading(false);
        return;
      }

      // Evidência de canal/conexão (core/tracking) prova transporte, não
      // que a posição deste motorista esteja atual. Live aqui exige uma
      // posição realtime efetivamente recebida E ainda fresca pelo carimbo
      // dela (driverLocationFreshness); assinatura criada, canal conectado
      // ou posição velha/repetida nunca afirmam "ao vivo".
      subscription = trackingService.subscribeToPosition(
        driverProfileId,
        (position: TrackingPosition) => {
          if (!active) return;
          const next = toDriverLocation(position);
          const currentMs = locationTimestampRef.current
            ? Date.parse(locationTimestampRef.current)
            : Number.NaN;
          const nextMs = Date.parse(next.timestamp);
          // Replay/fora de ordem não move o pin para trás nem renova o live.
          if (
            Number.isFinite(currentMs) &&
            Number.isFinite(nextMs) &&
            nextMs < currentMs
          ) {
            return;
          }
          applyLocation(next);
          setLastLivePositionTimestamp(next.timestamp);
        },
        'driver',
      );

      setLoading(false);
    };

    void init().catch((initError) => {
      if (!active) return;
      logger.error('[useDriverLocation] Tracking initialization failed', initError);
      resetEta();
      applyLocation(null);
      setError("Não foi possível iniciar o rastreamento desta corrida.");
      setLastLivePositionTimestamp(null);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [applyLocation, driverProfileId, enabled, rideId, subscribe, resetEta]);

  const calculateETA = useCallback(
    async (destLat: number, destLng: number) => {
      if (!location) {
        resetEta();
        return;
      }
      const destinationKey = rideEtaDestinationKey(destLat, destLng);
      if (!isValidRideEtaCoordinates(destLat, destLng)) {
        etaRequestRef.current += 1;
        setEtaState({
          kind: 'error',
          destinationKey,
          message: RIDE_ETA_ERROR_MESSAGE,
        });
        return;
      }

      const requestId = ++etaRequestRef.current;
      const originPositionMs = Date.parse(location.timestamp);
      setEtaState({ kind: 'loading', destinationKey });

      try {
        const response = await routingService.calculateSimpleETA(
          { latitude: location.latitude, longitude: location.longitude },
          { latitude: destLat, longitude: destLng },
          'car',
        );
        if (etaRequestRef.current !== requestId) return;

        const eta = driverEtaFromRoutingResponse(response);
        if (!eta || !Number.isFinite(originPositionMs)) {
          // Resposta ausente/inválida é erro — não reaproveita ETA anterior
          // nem inventa minutos (erro != vazio).
          setEtaState({
            kind: 'error',
            destinationKey,
            message: RIDE_ETA_ERROR_MESSAGE,
          });
          return;
        }

        setEtaState({
          kind: 'ready',
          eta,
          destinationKey,
          computedAtMs: Date.now(),
          originPositionMs,
        });
      } catch (routingError) {
        if (etaRequestRef.current !== requestId) return;
        logger.error('[useDriverLocation] Erro ao calcular ETA via routing real:', routingError);
        // ETA is never estimated locally when authoritative routing fails,
        // and the failure stays visible instead of looking like "no ETA".
        setEtaState({
          kind: 'error',
          destinationKey,
          message: RIDE_ETA_ERROR_MESSAGE,
        });
      }
    },
    [location, resetEta],
  );

  // ETA pronto expira sozinho: sem posição/cálculo novos ele vira `stale`
  // em vez de seguir afirmado como atual indefinidamente.
  useEffect(() => {
    if (etaState.kind !== 'ready') return;
    const expiresAtMs =
      Math.min(etaState.computedAtMs, etaState.originPositionMs) +
      RIDE_ETA_MAX_AGE_MS;
    const timer = setTimeout(
      () => {
        setEtaState((current) =>
          current.kind === 'ready' &&
          current.computedAtMs === etaState.computedAtMs &&
          current.destinationKey === etaState.destinationKey
            ? { kind: 'stale', destinationKey: current.destinationKey }
            : current,
        );
      },
      Math.max(0, expiresAtMs - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [etaState]);

  const refetch = useCallback(async () => {
    setError(null);

    try {
      if (rideId) {
        const access = await RideTrackingAccessService.getDriverPositionForRide(rideId);
        if (
          !access.success ||
          !access.data ||
          !access.data.trackingAllowed ||
          access.data.driverProfileId !== driverProfileId
        ) {
          resetEta();
          applyLocation(null);
          setLastLivePositionTimestamp(null);
          if (!access.success) {
            setError("Não foi possível autorizar o rastreamento desta corrida.");
          }
          return;
        }

        // Posição nova (ou ausente) invalida o ETA da posição anterior;
        // o recálculo é disparado pela mudança de localização. Leitura
        // REST é snapshot: não cria evidência live; sem posição, a
        // evidência anterior também cai (ausente ≠ ao vivo).
        resetEta();
        if (!access.data.position) setLastLivePositionTimestamp(null);
        applyLocation(
          access.data.position ? toDriverLocation(access.data.position) : null,
        );
        return;
      }

      const position = await trackingService.getCurrentPosition(
        driverProfileId,
        'driver',
      );
      resetEta();
      if (!position) setLastLivePositionTimestamp(null);
      applyLocation(position ? toDriverLocation(position) : null);
    } catch (refreshError) {
      resetEta();
      logger.error('[useDriverLocation] Tracking refresh failed', refreshError);
      setLastLivePositionTimestamp(null);
      setError("Não foi possível atualizar a localização agora.");
    }
  }, [applyLocation, driverProfileId, rideId, resetEta]);

  return {
    location,
    loading,
    error,
    etaState,
    hasLiveUpdate,
    freshness,
    locationAgeMs: freshness.ageMs,
    calculateETA,
    refetch,
  };
}
