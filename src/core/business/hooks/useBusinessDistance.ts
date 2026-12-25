/**
 * useBusinessDistance
 *
 * Hook para calcular distâncias entre a posição do usuário e empresas.
 * Adiciona campo `distance` (em metros) a cada empresa.
 *
 * SSOT para cálculo de distâncias no módulo de empresas.
 *
 * Distância só existe com os dois pares provados: número finito, faixa
 * WGS84 (lat ±90, lng ±180) e nunca o sentinela (0,0) de quem nunca foi
 * geocodificado. Coordenada impossível/não-finita é distância desconhecida
 * (`null`), nunca proximidade afirmada no selo, na ordenação ou no raio.
 */

import { useMemo } from 'react';
import { calculateDistance } from '@/shared/utils/geolocation';
import type { Business } from '@/core/business/types/Business';
import type { UserPosition } from './useUserPosition';

export interface BusinessWithDistance extends Business {
  /** Distância provada em metros da posição do usuário; null = desconhecida */
  distance: number | null;
}

function isProvenCoordinatePair(
  latitude: unknown,
  longitude: unknown,
): latitude is number {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180 &&
    !(latitude === 0 && longitude === 0)
  );
}

/** Distância exibível/ordenável: só número finito e não-negativo. */
export function isProvenDistanceMeters(
  distance: number | null | undefined,
): distance is number {
  return typeof distance === 'number' && Number.isFinite(distance) && distance >= 0;
}

/**
 * Distância provada entre usuário e empresa, ou `null` quando qualquer
 * par não é provado (sem coerção, sem clamp, sem meio-par).
 */
export function resolveProvenDistanceMeters(
  business: Pick<Business, 'address'>,
  userPosition: UserPosition | null,
): number | null {
  if (!userPosition) return null;

  const latitude = business.address?.latitude;
  const longitude = business.address?.longitude;

  if (
    !isProvenCoordinatePair(latitude, longitude) ||
    !isProvenCoordinatePair(userPosition.latitude, userPosition.longitude)
  ) {
    return null;
  }

  const distance = calculateDistance(
    userPosition.latitude,
    userPosition.longitude,
    latitude,
    longitude as number,
  );
  return isProvenDistanceMeters(distance) ? distance : null;
}

/** Ordena por distância provada; não provada vai ao fim, na ordem original. */
export function sortBusinessesByProvenDistance(
  businesses: BusinessWithDistance[],
): BusinessWithDistance[] {
  const proven = businesses.filter((business) =>
    isProvenDistanceMeters(business.distance),
  );
  const unproven = businesses.filter(
    (business) => !isProvenDistanceMeters(business.distance),
  );
  const sorted = [...proven].sort(
    (a, b) => (a.distance as number) - (b.distance as number),
  );
  return [...sorted, ...unproven];
}

/**
 * Hook que adiciona distância a cada empresa e permite ordenação
 */
export function useBusinessDistance(
  businesses: Business[],
  userPosition: UserPosition | null
): BusinessWithDistance[] {
  return useMemo(
    () =>
      businesses.map((business) => ({
        ...business,
        distance: resolveProvenDistanceMeters(business, userPosition),
      })),
    [businesses, userPosition],
  );
}

/**
 * Hook que ordena empresas por distância
 */
export function useSortedByDistance(
  businesses: BusinessWithDistance[]
): BusinessWithDistance[] {
  return useMemo(() => sortBusinessesByProvenDistance(businesses), [businesses]);
}

/**
 * Hook que filtra empresas dentro de um raio (em metros)
 */
export function useBusinessesWithinRadius(
  businesses: BusinessWithDistance[],
  radiusMeters: number
): BusinessWithDistance[] {
  return useMemo(() => {
    if (!isProvenDistanceMeters(radiusMeters)) return [];
    return businesses.filter(
      (business) =>
        isProvenDistanceMeters(business.distance) &&
        business.distance <= radiusMeters,
    );
  }, [businesses, radiusMeters]);
}
