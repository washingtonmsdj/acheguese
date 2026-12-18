/**
 * MapGeocodingAdapter
 *
 * Adapter público de mapas para o SSOT de geocoding em core/location.
 */

import {
  locationGeocodingService,
  type LocationGeocodingResult,
} from '@/core/location/services/LocationGeocodingService';
import { isValidCoordinates } from '../types/core';

export interface ReverseGeocodeResult {
  displayName: string;
  street?: string;
  number?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  locationId?: string | null;
  locationType?: string | null;
  territoryStatus?: 'matched' | 'partial' | 'unmatched';
}

export interface ForwardGeocodeResult {
  latitude: number;
  longitude: number;
  displayName: string;
  street?: string;
  number?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  locationId?: string | null;
  locationType?: string | null;
  territoryStatus?: 'matched' | 'partial' | 'unmatched';
}

function mapLocationInfo(result: LocationGeocodingResult) {
  return locationGeocodingService.extractLocationInfo(result);
}

function mapForwardResult(result: LocationGeocodingResult): ForwardGeocodeResult {
  // Payload malformado do provedor nunca vira marcador/coordenada inventada:
  // falha fechada em vez de descartar em silêncio ou propagar NaN/fora do WGS84.
  if (!result.coordinates || !isValidCoordinates(result.coordinates)) {
    throw new Error('GeocodingService: resultado com coordenadas inválidas');
  }
  const locationInfo = mapLocationInfo(result);

  return {
    latitude: result.coordinates.latitude,
    longitude: result.coordinates.longitude,
    displayName: result.displayAddress,
    street: result.providerAddress.street ?? undefined,
    number: result.providerAddress.number ?? undefined,
    neighborhood: locationInfo.neighborhood ?? undefined,
    city: locationInfo.city ?? undefined,
    state: locationInfo.state ?? undefined,
    postalCode: result.systemAddress.postalCode ?? undefined,
    locationId: locationInfo.locationId,
    locationType: locationInfo.locationType,
    territoryStatus: locationInfo.territoryStatus,
  };
}

function mapReverseResult(result: LocationGeocodingResult): ReverseGeocodeResult {
  const locationInfo = mapLocationInfo(result);

  return {
    displayName: result.displayAddress,
    street: result.providerAddress.street ?? undefined,
    number: result.providerAddress.number ?? undefined,
    neighborhood: locationInfo.neighborhood ?? undefined,
    city: locationInfo.city ?? undefined,
    state: locationInfo.state ?? undefined,
    country: result.systemAddress.country ?? undefined,
    postalCode: result.systemAddress.postalCode ?? undefined,
    locationId: locationInfo.locationId,
    locationType: locationInfo.locationType,
    territoryStatus: locationInfo.territoryStatus,
  };
}

export class GeocodingService {
  /**
   * Erro do SSOT/provedor PROPAGA (erro ≠ vazio): `[]` só significa
   * "nenhum resultado comprovado". Engolir a falha aqui fazia os
   * consumidores (que já têm catch com toast de falha) anunciarem
   * "endereço não encontrado / fora da cobertura" numa queda de rede/DB.
   */
  async geocode(address: string): Promise<ForwardGeocodeResult[]> {
    const results = await locationGeocodingService.geocode({
      query: address,
      country: 'BR',
      limit: 5,
    });

    return results.map(mapForwardResult);
  }

  async forwardGeocode(address: string): Promise<ForwardGeocodeResult | null> {
    const results = await this.geocode(address);
    return results[0] ?? null;
  }

  /**
   * `null` só é ausência comprovada (SSOT retornou null). Coordenada
   * inválida (NaN/Infinity/fora do WGS84) e erro do SSOT/provedor lançam,
   * nunca viram "fora da cobertura".
   */
  async reverseGeocode(
    latitude: number,
    longitude: number,
  ): Promise<ReverseGeocodeResult | null> {
    if (!isValidCoordinates({ latitude, longitude })) {
      throw new RangeError(
        `GeocodingService.reverseGeocode: coordenadas inválidas (${latitude}, ${longitude})`,
      );
    }

    const result = await locationGeocodingService.reverseGeocode({
      latitude,
      longitude,
      detailLevel: 'suburb',
    });

    return result ? mapReverseResult(result) : null;
  }

  formatCompactAddress(result: ReverseGeocodeResult): string {
    const primary =
      result.street && result.number
        ? `${result.street}, ${result.number}`
        : result.street ?? result.displayName;

    return [primary, result.neighborhood, result.city].filter(Boolean).join(' - ');
  }

  extractLocationInfo(result: ReverseGeocodeResult | ForwardGeocodeResult): {
    city?: string;
    neighborhood?: string;
    state?: string;
    locationId?: string | null;
    locationType?: string | null;
    territoryStatus?: 'matched' | 'partial' | 'unmatched';
  } {
    return {
      city: result.city,
      neighborhood: result.neighborhood,
      state: result.state,
      locationId: result.locationId,
      locationType: result.locationType,
      territoryStatus: result.territoryStatus,
    };
  }
}

export const geocodingService = new GeocodingService();
