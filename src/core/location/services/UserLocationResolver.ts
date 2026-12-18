import { extractErrorMessage } from "@/shared/utils/friendlyError";
/**
 * UserLocationResolver - SSOT para resolucao de posicao do usuario
 *
 * Fallback progressivo:
 * 1. GPS do dispositivo (se permitido)
 * 2. Cache de GPS recente
 * 3. Territorio ativo no seletor
 * 4. Cidade de lancamento configurada
 */

import { GEOLOCATION_RUNTIME } from "@/shared/config/geolocation";
import { MAP_DEFAULT_COORDINATES, MAP_DEFAULT_LOCATION } from "@/shared/config/mapDefaults";
import {
  GeolocationService,
  isGeolocationPermissionDeniedError,
} from "@/shared/services/GeolocationService";
import { logger } from "@/shared/utils/logger";
import { isValidCoordinates } from "@/shared/validation/validators/common.validators";
import { locationContextStore } from "../stores/LocationContextStore";
import type { Location } from "../types";
import type { ResolvedEntityLocation } from "../types/entityLocation";

export interface UserLocationResolverOptions {
  tryGps?: boolean;
  gpsTimeout?: number;
  useCache?: boolean;
  territoryLocation?: Location | null;
}

/** Accuracy só é evidência se finita e não-negativa. */
function isValidAccuracy(accuracy: unknown): accuracy is number {
  return typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0;
}

/**
 * Centro territorial vem de metadata (JSON livre): só número finito ou
 * string numérica não-vazia contam. Number("")/Number(null) === 0 e
 * Number(true) === 1 inventariam coordenada com o nome do território.
 */
function parseMetadataCoordinate(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

class UserLocationResolverClass {
  private getSystemFallbackCenter(): { lat: number; lng: number } {
    return {
      lat: MAP_DEFAULT_COORDINATES.latitude,
      lng: MAP_DEFAULT_COORDINATES.longitude,
    };
  }

  async resolve(options: UserLocationResolverOptions = {}): Promise<ResolvedEntityLocation> {
    const {
      tryGps = true,
      gpsTimeout = GEOLOCATION_RUNTIME.requestTimeoutMs,
      useCache = true,
      territoryLocation,
    } = options;

    if (tryGps) {
      try {
        const result = await GeolocationService.getCurrentLocation({
          useCache,
          timeout: gpsTimeout,
          maxRetries: 2,
        });

        if (
          !isValidCoordinates(result.coords.latitude, result.coords.longitude) ||
          !isValidAccuracy(result.coords.accuracy)
        ) {
          throw new Error("Coordenadas GPS inválidas (fora do WGS84 ou accuracy inválida)");
        }

        return {
          entityType: "user_gps",
          source: result.source === "ip" ? "ip_geolocation" : "gps",
          latitude: result.coords.latitude,
          longitude: result.coords.longitude,
          accuracy: result.coords.accuracy,
          locationId: null,
          locationName: null,
          confidence: result.isHighAccuracy ? "high" : result.source === "ip" ? "low" : "medium",
        };
      } catch (error: unknown) {
        const message = extractErrorMessage(error, "");
        if (isGeolocationPermissionDeniedError(error)) {
          logger.info("[UserLocationResolver] GPS negado, usando fallback territorial");
        } else {
          logger.warn("[UserLocationResolver] GPS falhou, usando fallback territorial", message);
        }
      }
    }

    return this.resolveFromTerritory(territoryLocation);
  }

  resolveFromTerritory(locationOverride?: Location | null): ResolvedEntityLocation {
    const loc = locationOverride === undefined
      ? locationContextStore.getActiveTerritory()?.location ?? null
      : locationOverride;

    if (loc) {
      const metaLat = parseMetadataCoordinate(loc.metadata?.center_latitude);
      const metaLng = parseMetadataCoordinate(loc.metadata?.center_longitude);
      if (
        metaLat !== null &&
        metaLng !== null &&
        isValidCoordinates(metaLat, metaLng) &&
        !(Math.abs(metaLat) < 0.000001 && Math.abs(metaLng) < 0.000001)
      ) {
        return {
          entityType: "user_gps",
          source: "territory_center",
          latitude: metaLat,
          longitude: metaLng,
          accuracy: 5000,
          locationId: loc.id,
          locationName: loc.name,
          confidence: "low",
        };
      }
    }

    const fallback = this.getSystemFallbackCenter();
    return {
      entityType: "user_gps",
      source: "territory_center",
      latitude: fallback.lat,
      longitude: fallback.lng,
      accuracy: 10000,
      locationId: null,
      locationName: MAP_DEFAULT_LOCATION.city,
      confidence: "low",
    };
  }

  async isGpsAvailable(): Promise<boolean> {
    if (!("geolocation" in navigator)) return false;
    const permission = await GeolocationService.checkPermission();
    return permission === "granted";
  }

  isGoodForProximity(location: ResolvedEntityLocation): boolean {
    if (!isValidCoordinates(location.latitude, location.longitude)) return false;
    return location.source === "gps" && isValidAccuracy(location.accuracy) && location.accuracy < 1000;
  }
}

export const userLocationResolver = new UserLocationResolverClass();
