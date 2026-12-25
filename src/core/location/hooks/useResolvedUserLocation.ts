/**
 * useResolvedUserLocation - Hook SSOT para posição do usuário com fallback.
 *
 * Resolve a posição do usuário com estratégia progressiva:
 * 1. GPS, se permitido.
 * 2. Território ativo no seletor.
 * 3. Centro padrão configurado por ambiente.
 *
 * Diferente de useGeolocation, este hook sempre retorna uma posição útil
 * após a resolução, mesmo sem GPS.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { isValidCoordinates } from '@/shared/validation';
import { userLocationResolver } from '../services/UserLocationResolver';
import type { Location } from '../types';
import type { ResolvedEntityLocation } from '../types/entityLocation';
import { useLocationContext } from './useLocationContext';

export type LocationResolutionStatus =
  | 'idle'
  | 'resolving'
  | 'gps'
  | 'territory'
  | 'fallback'
  | 'error';

export interface UseResolvedUserLocationOptions {
  /** Solicitar GPS automaticamente ao montar. */
  autoResolve?: boolean;
  /** Tentar GPS antes do fallback territorial. */
  tryGps?: boolean;
  /** Território explícito da rota. undefined mantém o store como fallback. */
  territoryLocation?: Location | null;
}

export interface UseResolvedUserLocationReturn {
  /** Posição resolvida. */
  location: ResolvedEntityLocation | null;
  /** Status da resolução. */
  status: LocationResolutionStatus;
  /** Se a posição veio de GPS real. */
  isGps: boolean;
  /** Se a posição é boa o suficiente para proximidade precisa. */
  isGoodForProximity: boolean;
  /** Coordenadas simplificadas. */
  coords: { latitude: number; longitude: number } | null;
  /** Solicitar resolução ou re-resolução. */
  resolve: () => Promise<void>;
  /** Se está carregando. */
  isLoading: boolean;
  /** Mensagem explicativa para o usuário sobre a fonte. */
  sourceMessage: string;
}

export function useResolvedUserLocation(
  options: UseResolvedUserLocationOptions = {},
): UseResolvedUserLocationReturn {
  const { autoResolve = true, tryGps = true, territoryLocation } = options;
  const { activeTerritory } = useLocationContext();

  const [location, setLocation] = useState<ResolvedEntityLocation | null>(null);
  const [status, setStatus] = useState<LocationResolutionStatus>('idle');
  const [isLoading, setIsLoading] = useState(false);
  const resolvedOnce = useRef(false);
  const requestSeq = useRef(0);

  // Território que a posição aplicada representa; a troca dele (e só ela)
  // re-sincroniza uma posição territorial/fallback já resolvida.
  const territoryKey = territoryLocation !== undefined
    ? `explicit:${territoryLocation?.id ?? 'null'}`
    : `store:${activeTerritory?.location.id ?? 'null'}`;
  const territoryKeyRef = useRef(territoryKey);
  territoryKeyRef.current = territoryKey;
  const appliedTerritoryKey = useRef<string | null>(null);

  // SSOT status<-fonte: todo caminho (resolve, catch, troca de território)
  // deriva o status do resultado real, nunca presume fallback/território.
  const applyResult = useCallback((result: ResolvedEntityLocation, key: string) => {
    appliedTerritoryKey.current = key;
    const hasCoords = result.latitude != null || result.longitude != null;
    if (hasCoords && !isValidCoordinates(result.latitude, result.longitude)) {
      setLocation(null);
      setStatus('error');
      return;
    }
    setLocation(result);
    if (result.source === 'gps') {
      setStatus('gps');
    } else if (result.source === 'territory_center' && result.locationId) {
      setStatus('territory');
    } else {
      // Inclui ip_geolocation: sem GPS preciso, mas a mensagem diz a fonte.
      setStatus('fallback');
    }
  }, []);

  const resolve = useCallback(async () => {
    const seq = ++requestSeq.current;
    const key = territoryKeyRef.current;
    setIsLoading(true);
    setStatus('resolving');

    try {
      const result = await userLocationResolver.resolve({ tryGps, territoryLocation });
      if (seq !== requestSeq.current) return; // resolução mais nova já venceu
      applyResult(result, key);
    } catch {
      if (seq !== requestSeq.current) return;
      try {
        applyResult(userLocationResolver.resolveFromTerritory(territoryLocation), key);
      } catch {
        appliedTerritoryKey.current = key;
        setLocation(null);
        setStatus('error');
      }
    } finally {
      if (seq === requestSeq.current) setIsLoading(false);
    }
  }, [applyResult, territoryLocation, tryGps]);

  useEffect(() => {
    if (!autoResolve) {
      resolvedOnce.current = false; // reativar resolve de novo, sem posição velha
      return;
    }
    if (!resolvedOnce.current) {
      resolvedOnce.current = true;
      resolve();
    }
  }, [autoResolve, resolve]);

  useEffect(() => {
    if (status !== 'territory' && status !== 'fallback') return;
    if (appliedTerritoryKey.current === territoryKey) return;
    try {
      applyResult(userLocationResolver.resolveFromTerritory(territoryLocation), territoryKey);
    } catch {
      appliedTerritoryKey.current = territoryKey;
      setLocation(null);
      setStatus('error');
    }
  }, [activeTerritory, applyResult, status, territoryKey, territoryLocation]);

  const isGps = location?.source === 'gps';
  const isGoodForProximity = location ? userLocationResolver.isGoodForProximity(location) : false;

  const coords = location && isValidCoordinates(location.latitude, location.longitude)
    ? { latitude: location.latitude, longitude: location.longitude as number }
    : null;

  const sourceMessage = (() => {
    switch (status) {
      case 'gps':
        return 'Usando sua localização GPS';
      case 'territory':
        return `Mostrando resultados ${location?.locationName ? `em ${location.locationName}` : 'do território selecionado'}`;
      case 'fallback':
        return location?.source === 'ip_geolocation'
          ? 'Usando localização aproximada por IP'
          : 'Mostrando resultados da região padrão';
      case 'error':
        return 'Não foi possível obter sua localização';
      case 'resolving':
        return 'Obtendo localização...';
      default:
        return '';
    }
  })();

  return {
    location,
    status,
    isGps,
    isGoodForProximity,
    coords,
    resolve,
    isLoading,
    sourceMessage,
  };
}
