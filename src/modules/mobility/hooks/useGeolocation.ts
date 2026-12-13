/**
 * useGeolocation (mobility)
 *
 * Hook de geolocalização para o módulo de mobilidade.
 * Delega ao GeolocationService compartilhado (SSOT).
 */

import { useState, useCallback } from 'react';
import { GeolocationService } from '@/shared/services/GeolocationService';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

export interface GeolocationCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
}


export function useGeolocation() {
  const [coordinates, setCoordinates] = useState<GeolocationCoordinates | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string } | null>(null);
  const supported = typeof navigator !== 'undefined' && 'geolocation' in navigator;

  const requestLocation = useCallback(async (): Promise<GeolocationCoordinates | null> => {
    if (!supported) {
      setError({ message: 'Geolocalização não suportada' });
      return null;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await GeolocationService.getCurrentLocation({ useCache: true });
      const coords: GeolocationCoordinates = {
        latitude: result.coords.latitude,
        longitude: result.coords.longitude,
        accuracy: result.coords.accuracy,
      };
      setCoordinates(coords);
      return coords;
    } catch (err: unknown) {
      setError({ message: getFriendlyErrorMessage(err) });
      return null;
    } finally {
      setLoading(false);
    }
  }, [supported]);

  const clearLocation = useCallback(() => {
    setCoordinates(null);
    setError(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { coordinates, loading, error, requestLocation, clearLocation, clearError, supported };
}
