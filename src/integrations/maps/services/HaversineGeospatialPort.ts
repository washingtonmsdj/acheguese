/**
 * HaversineGeospatialPort - cálculo geoespacial baseado em locations.
 *
 * Implementação real de IGeospatialPort para distância territorial simples,
 * usando o centro territorial SSOT de locations
 * (metadata.center_latitude/center_longitude, mesma fonte do
 * UserLocationResolver e do BoundaryService).
 *
 * Fail-closed: coordenada ausente, não-numérica ou fora do WGS84 é
 * COORDINATES_NOT_FOUND — nunca distância inventada via Number(...) cru.
 */

import type { IGeospatialPort, GeospatialError, GeospatialErrorCode } from '@/core/coverage/index';
import type { ILocationRepository } from '@/core/location/repositories/ILocationRepository';
type Location = NonNullable<Awaited<ReturnType<ILocationRepository['findById']>>>;
import { isValidCoordinates } from '@/shared/validation/validators/common.validators';

export class HaversineGeospatialPort implements IGeospatialPort {
  constructor(private locationRepository: ILocationRepository) {}

  async isWithinRadius(
    origin_location_id: string,
    target_location_id: string,
    radius_km: number
  ): Promise<boolean> {
    if (!Number.isFinite(radius_km) || radius_km < 1 || radius_km > 100) {
      throw this.createError('INVALID_RADIUS' as GeospatialErrorCode, `Radius must be between 1 and 100 km`);
    }

    const distance = await this.calculateDistance(origin_location_id, target_location_id);
    return distance <= radius_km;
  }

  async calculateDistance(location_id_a: string, location_id_b: string): Promise<number> {
    const locationA = await this.locationRepository.findById(location_id_a);
    const locationB = await this.locationRepository.findById(location_id_b);

    if (!locationA) {
      throw this.createError('LOCATION_NOT_FOUND' as GeospatialErrorCode, `Location ${location_id_a} not found`);
    }

    if (!locationB) {
      throw this.createError('LOCATION_NOT_FOUND' as GeospatialErrorCode, `Location ${location_id_b} not found`);
    }

    const centerA = this.territoryCenter(locationA);
    if (!centerA) {
      throw this.createError('COORDINATES_NOT_FOUND' as GeospatialErrorCode, `Coordinates not found for location ${location_id_a}`);
    }

    const centerB = this.territoryCenter(locationB);
    if (!centerB) {
      throw this.createError('COORDINATES_NOT_FOUND' as GeospatialErrorCode, `Coordinates not found for location ${location_id_b}`);
    }

    return this.haversineDistance(
      centerA.latitude,
      centerA.longitude,
      centerB.latitude,
      centerB.longitude
    );
  }

  /**
   * Centro territorial SSOT. Só número finito dentro do WGS84 conta;
   * string/booleano/NaN/fora do intervalo é ausência, não coordenada.
   */
  private territoryCenter(location: Location): { latitude: number; longitude: number } | null {
    const latitude = location.metadata?.center_latitude;
    const longitude = location.metadata?.center_longitude;
    if (!isValidCoordinates(latitude, longitude) || typeof longitude !== 'number') {
      return null;
    }
    return { latitude, longitude };
  }

  /**
   * Fórmula de Haversine para calcular distância entre dois pontos
   */
  private haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371; // Raio da Terra em km
    const dLat = this.toRad(lat2 - lat1);
    const dLon = this.toRad(lon2 - lon1);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = R * c;

    return Math.round(distance * 100) / 100; // Arredondar para 2 casas decimais
  }

  private toRad(degrees: number): number {
    return (degrees * Math.PI) / 180;
  }

  private createError(code: GeospatialErrorCode, message: string): GeospatialError {
    return { code, message };
  }
}

