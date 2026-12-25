import { extractErrorMessage } from "@/shared/utils/friendlyError";
/**
 * useAddressInput Hook
 *
 * Hook reutilizável para gerenciar inputs de endereço com:
 * - Geocoding automático
 * - Captura de GPS
 * - Validação de território
 * - Feedback visual
 *
 * @module mobility/hooks/useAddressInput
 */
import { useState, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { geocodingService } from '@/core/maps/services/MapGeocodingAdapter';
import type { GeolocationCoordinates } from '@/modules/mobility/hooks/useGeolocation';
import { GEOLOCATION_RUNTIME } from '@/shared/config/geolocation';
import { GeolocationService } from '@/shared/services/GeolocationService';
import { logger } from '@/shared/utils/logger';

export interface AddressInputResult {
  text: string;
  coords: GeolocationCoordinates;
  locationId: string;
  displayName: string;
}

export interface UseAddressInputReturn {
  text: string;
  coords: GeolocationCoordinates | null;
  locationId: string;
  isValid: boolean;
  isLoading: boolean;
  isGeocodingGPS: boolean;
  setText: (text: string) => void;
  clear: () => void;
  captureGPS: () => Promise<void>;
  geocode: () => Promise<AddressInputResult | null>;
  hasGPS: boolean;
  hasLocationId: boolean;
}

interface UseAddressInputOptions {
  onValidated?: (result: AddressInputResult) => void;
  onError?: (error: string) => void;
  autoGeocodeOnBlur?: boolean;
}


/** Coordenada só é fato dentro do contrato WGS84 (≠ 0,0 = ausência). */
function isValidCoords(latitude: unknown, longitude: unknown): boolean {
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

function trimmedOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function useAddressInput(options: UseAddressInputOptions = {}): UseAddressInputReturn {
  const { onValidated, onError } = options;

  const [text, setText] = useState('');
  const [coords, setCoords] = useState<GeolocationCoordinates | null>(null);
  const [locationId, setLocationId] = useState('');
  const [isValid, setIsValid] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGeocodingGPS, setIsGeocodingGPS] = useState(false);
  // Geração: editar/limpar invalida qualquer resolução em voo — resultado
  // tardio nunca sobrescreve a edição mais nova nem valida endereço velho.
  const generationRef = useRef(0);
  const textRef = useRef('');

  const clear = useCallback(() => {
    generationRef.current += 1;
    textRef.current = '';
    setText('');
    setCoords(null);
    setLocationId('');
    setIsValid(false);
    setIsLoading(false);
    setIsGeocodingGPS(false);
  }, []);

  const handleSetText = useCallback((newText: string) => {
    if (newText !== textRef.current) {
      generationRef.current += 1;
      setCoords(null);
      setLocationId('');
      setIsValid(false);
      setIsLoading(false);
      setIsGeocodingGPS(false);
    }
    textRef.current = newText;
    setText(newText);
  }, []);

  const geocode = useCallback(async (): Promise<AddressInputResult | null> => {
    const trimmedText = text.trim();
    if (!trimmedText) return null;

    const generation = ++generationRef.current;
    const isCurrent = () => generationRef.current === generation;
    setIsLoading(true);

    try {
      const results = await geocodingService.geocode(trimmedText);
      if (!isCurrent()) return null;
      const list = Array.isArray(results) ? results : [];
      // Só valida match dentro do contrato completo (território provado,
      // coordenada WGS84, nome exibível); fora disso é ausência, não fato.
      const bestMatch = list.find(
        (result) =>
          result &&
          trimmedOrNull(result.locationId) &&
          trimmedOrNull(result.displayName) &&
          isValidCoords(result.latitude, result.longitude),
      );

      if (!bestMatch) {
        const errorMsg = list.length
          ? 'Esse endereço ainda não foi reconciliado com um território atendido.'
          : 'Endereço não encontrado. Tente ser mais específico.';
        toast.error(errorMsg);
        onError?.(errorMsg);
        setCoords(null);
        setLocationId('');
        setIsValid(false);
        return null;
      }

      const locationIdValue = trimmedOrNull(bestMatch.locationId)!;
      const displayName = trimmedOrNull(bestMatch.displayName)!;
      const newCoords: GeolocationCoordinates = {
        latitude: bestMatch.latitude,
        longitude: bestMatch.longitude,
        accuracy: 0,
      };

      const result: AddressInputResult = {
        text: displayName,
        coords: newCoords,
        locationId: locationIdValue,
        displayName,
      };

      textRef.current = displayName;
      setText(displayName);
      setCoords(newCoords);
      setLocationId(locationIdValue);
      setIsValid(true);
      onValidated?.(result);
      return result;
    } catch (error) {
      if (!isCurrent()) return null;
      logger.error('useAddressInput.geocode', error as Error, { text: trimmedText });
      const errorMsg = 'Não foi possível validar o endereço informado.';
      toast.error(errorMsg);
      onError?.(errorMsg);
      setIsValid(false);
      return null;
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }, [text, onValidated, onError]);

  const captureGPS = useCallback(async (): Promise<void> => {
    const generation = ++generationRef.current;
    const isCurrent = () => generationRef.current === generation;
    setIsGeocodingGPS(true);

    const fail = (errorMsg: string) => {
      // Falha nunca deixa coords/hasGPS de um sucesso que não houve.
      setCoords(null);
      setLocationId('');
      setIsValid(false);
      toast.warning(errorMsg);
      onError?.(errorMsg);
    };

    try {
      const location = await GeolocationService.getCurrentLocation({
        useCache: false,
        timeout: GEOLOCATION_RUNTIME.interactivePreciseTimeoutMs,
        gpsMode: 'precise',
        allowIpFallback: false,
      });
      if (!isCurrent()) return;
      const raw = location?.coords;
      if (
        !raw ||
        !isValidCoords(raw.latitude, raw.longitude) ||
        typeof raw.accuracy !== 'number' ||
        !Number.isFinite(raw.accuracy) ||
        raw.accuracy < 0
      ) {
        fail('Não foi possível obter uma localização GPS válida.');
        return;
      }
      const gpsCoords: GeolocationCoordinates = {
        latitude: raw.latitude,
        longitude: raw.longitude,
        accuracy: raw.accuracy,
      };

      const result = await geocodingService.reverseGeocode(gpsCoords.latitude, gpsCoords.longitude);
      if (!isCurrent()) return;

      if (!result) {
        fail('Não foi possível obter endereço da localização GPS.');
        return;
      }

      const displayName = trimmedOrNull(geocodingService.formatCompactAddress(result));
      const info = geocodingService.extractLocationInfo(result);
      const locId = trimmedOrNull(info?.locationId);

      if (!locId || !displayName) {
        fail('Localização GPS fora do território atendido.');
        return;
      }

      textRef.current = displayName;
      setText(displayName);
      setCoords(gpsCoords);
      setLocationId(locId);
      setIsValid(true);
      onValidated?.({
        text: displayName,
        coords: gpsCoords,
        locationId: locId,
        displayName,
      });
    } catch (error) {
      if (!isCurrent()) return;
      logger.info('useAddressInput.captureGPS unavailable', {
        message: extractErrorMessage(error),
      });
      setCoords(null);
      setLocationId('');
      setIsValid(false);
    } finally {
      if (isCurrent()) setIsGeocodingGPS(false);
    }
  }, [onValidated, onError]);

  return {
    text,
    coords,
    locationId,
    isValid,
    isLoading,
    isGeocodingGPS,
    setText: handleSetText,
    clear,
    captureGPS,
    geocode,
    hasGPS: Boolean(coords),
    hasLocationId: Boolean(locationId),
  };
}
