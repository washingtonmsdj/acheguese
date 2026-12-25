/**
 * useGeocoding - hooks de geocoding/reverse geocoding.
 *
 * SSOT:
 * - Consome locationGeocodingService (camada central de reconciliacao territorial).
 *
 * Fail-closed (onda 329B): coordenada so e afirmada com prova WGS84
 * (finita, dentro dos limites, fora do sentinela 0,0), a fonte nunca e
 * inventada (resultado ViaCEP nao vira "nominatim"), confianca fora de
 * [0,1] e payload malformado sao erro — nunca resultado vazio nem
 * referencia de proximidade persistida sem prova. Opcoes malformadas
 * desabilitam a query em vez de quebrar ou habilitar busca nao pedida.
 */

import { useQuery } from '@tanstack/react-query';
import { locationGeocodingService } from '@/core/location/services/LocationGeocodingService';

interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface Address {
  street?: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  country?: string;
  postal_code?: string;
  formatted?: string;
}

/** Fontes reais dos providers do servico central; nenhuma outra e afirmada. */
export type GeocodingSource = 'nominatim' | 'viacep';

export interface GeocodingResult {
  coordinates: Coordinates;
  address: Address;
  confidence: number;
  source: GeocodingSource;
}

export interface ReverseGeocodingResult {
  address: Address;
  confidence: number;
  source: GeocodingSource;
}

export interface UseGeocodingOptions {
  address: string;
  enabled?: boolean;
  countryCode?: string;
}

export interface UseReverseGeocodingOptions {
  coordinates: Coordinates | null;
  enabled?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Coordenada provada: WGS84 finita e fora do sentinela 0,0 (oceano). */
function provenCoordinates(value: unknown): Coordinates | null {
  if (!isRecord(value)) return null;
  const { latitude, longitude } = value;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

function provenSource(value: unknown): GeocodingSource {
  if (value === 'nominatim' || value === 'viacep') return value;
  throw new Error('Geocoding retornou fonte desconhecida');
}

function provenConfidence(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error('Geocoding retornou confianca invalida');
  }
  return value;
}

/** Campo de endereco: texto aparado, ausencia vira undefined, outro tipo e erro. */
function addressField(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new Error('Geocoding retornou campo de endereco invalido');
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function provenAddress(result: Record<string, unknown>): Address {
  const { providerAddress, systemAddress, displayAddress } = result;
  if (!isRecord(providerAddress) || !isRecord(systemAddress)) {
    throw new Error('Geocoding retornou endereco malformado');
  }
  if (typeof displayAddress !== 'string' || !displayAddress.trim()) {
    throw new Error('Geocoding retornou endereco sem rotulo');
  }
  return {
    street: addressField(providerAddress.street),
    number: addressField(providerAddress.number),
    complement: addressField(providerAddress.complement),
    neighborhood: addressField(systemAddress.neighborhood),
    city: addressField(systemAddress.city),
    state: addressField(systemAddress.state),
    country: addressField(systemAddress.country),
    postal_code: addressField(systemAddress.postalCode),
    formatted: displayAddress.trim(),
  };
}

function provenResult(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error('Geocoding retornou resultado malformado');
  }
  return value;
}

/** enabled so habilita quando ausente (padrao) ou exatamente true. */
function isEnabled(value: unknown): boolean {
  return value === undefined || value === true;
}

export function useGeocoding(options: UseGeocodingOptions) {
  const opts: Record<string, unknown> = isRecord(options) ? options : {};
  const address = typeof opts.address === 'string' ? opts.address.trim() : '';
  const countryCode =
    opts.countryCode === undefined
      ? 'BR'
      : typeof opts.countryCode === 'string' && /^[A-Za-z]{2}$/.test(opts.countryCode.trim())
        ? opts.countryCode.trim().toUpperCase()
        : null;

  return useQuery({
    queryKey: ['geocoding', address, countryCode],
    queryFn: async (): Promise<GeocodingResult | null> => {
      if (!address || countryCode === null) {
        throw new Error('Geocoding chamado sem endereco/pais provado');
      }
      const results: unknown = await locationGeocodingService.geocode({
        query: address,
        country: countryCode,
        limit: 1,
      });

      if (!Array.isArray(results)) {
        throw new Error('Geocoding retornou lista malformada');
      }
      if (results.length === 0) {
        return null;
      }

      const result = provenResult(results[0]);
      const coordinates = provenCoordinates(result.coordinates);
      if (!coordinates) {
        throw new Error('Geocoding retornou coordenada nao provada');
      }

      return {
        coordinates,
        address: provenAddress(result),
        confidence: provenConfidence(result.confidence),
        source: provenSource(result.source),
      };
    },
    enabled: isEnabled(opts.enabled) && address.length >= 3 && countryCode !== null,
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24 * 7,
  });
}

export function useReverseGeocoding(options: UseReverseGeocodingOptions) {
  const opts: Record<string, unknown> = isRecord(options) ? options : {};
  const coordinates = provenCoordinates(opts.coordinates);

  return useQuery({
    queryKey: ['reverse-geocoding', coordinates?.latitude, coordinates?.longitude],
    queryFn: async (): Promise<ReverseGeocodingResult | null> => {
      if (!coordinates) {
        throw new Error('Reverse geocoding chamado sem coordenada provada');
      }

      const raw: unknown = await locationGeocodingService.reverseGeocode({
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
      });

      if (raw === null || raw === undefined) {
        return null;
      }

      const result = provenResult(raw);
      return {
        address: provenAddress(result),
        confidence: provenConfidence(result.confidence),
        source: provenSource(result.source),
      };
    },
    enabled: isEnabled(opts.enabled) && coordinates !== null,
    staleTime: 1000 * 60 * 60 * 24,
    gcTime: 1000 * 60 * 60 * 24 * 7,
  });
}
