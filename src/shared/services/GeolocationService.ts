import { extractErrorMessage, getErrorDetails } from "@/shared/utils/friendlyError";
/**
 * GeolocationService — SSOT de infraestrutura para geolocalizacao do device.
 *
 * Responsabilidades:
 * - encapsular Browser Geolocation API;
 * - aplicar politica canonica de cache/timeout/retry;
 * - normalizar erros de permissao e contexto inseguro;
 * - fornecer fallback de IP para consultas one-shot quando aplicavel;
 * - expor watch/clearWatch para consumidores de rastreamento.
 */
import { GEOLOCATION_RUNTIME } from "@/shared/config/geolocation";
import { fetchJsonBounded } from "@/shared/utils/boundedJsonFetch";
import { logger } from "@/shared/utils/logger";

export interface GeolocationCoords {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number | null;
  altitudeAccuracy: number | null;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

export interface GeolocationResult {
  coords: GeolocationCoords;
  source: "gps" | "ip" | "cache";
  isHighAccuracy: boolean;
}

export interface GeolocationOptions {
  useCache?: boolean;
  timeout?: number;
  maxRetries?: number;
  onProgress?: (attempt: number, maxAttempts: number) => void;
  forcePrompt?: boolean;
  allowIpFallback?: boolean;
  gpsMode?: "adaptive" | "precise";
}

export interface GeolocationWatchOptions {
  timeout?: number;
  maximumAge?: number;
  enableHighAccuracy?: boolean;
}

export type GeolocationErrorCode =
  | "PERMISSION_DENIED"
  | "POSITION_UNAVAILABLE"
  | "NOT_SUPPORTED"
  | "INSECURE_CONTEXT";

export function getGeolocationErrorCode(error: unknown): GeolocationErrorCode | undefined {
  // code de geolocalizacao pode ser numerico (1/2/3): o nucleo so devolve
  // o code string; numerico e tratado em isGeolocationPermissionDeniedError.
  return (getErrorDetails(error).code || undefined) as
    | GeolocationErrorCode
    | undefined;
}

export function isGeolocationPermissionDeniedError(error: unknown): boolean {
  const candidate = error as { code?: unknown } | null;
  const message = extractErrorMessage(error, "").toLowerCase();
  return (
    candidate?.code === 1 ||
    candidate?.code === "PERMISSION_DENIED" ||
    message.includes("permission denied") ||
    message.includes("user denied")
  );
}

/**
 * Coordenada só é posição provada se for número finito em WGS84 e não
 * for a sentinela 0,0 (oceano, padrão de payload ausente/coagido).
 * Sem coerção: string/null/boolean nunca viram coordenada.
 */
function hasValidCoordinates(
  coords: { latitude?: unknown; longitude?: unknown } | null | undefined,
): boolean {
  if (!coords || typeof coords !== "object") return false;
  const { latitude, longitude } = coords;
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180 &&
    !(latitude === 0 && longitude === 0)
  );
}

function isFiniteOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

/** Coords completas provadas: coordenada WGS84 + accuracy/timestamp sãos. */
function hasValidCoords(coords: unknown): coords is GeolocationCoords {
  if (!coords || typeof coords !== "object") return false;
  const c = coords as Record<string, unknown>;
  return (
    hasValidCoordinates(c) &&
    typeof c.accuracy === "number" &&
    Number.isFinite(c.accuracy) &&
    c.accuracy >= 0 &&
    typeof c.timestamp === "number" &&
    Number.isFinite(c.timestamp) &&
    c.timestamp >= 0 &&
    isFiniteOrNull(c.altitude) &&
    isFiniteOrNull(c.altitudeAccuracy) &&
    (c.altitudeAccuracy === null ||
      (typeof c.altitudeAccuracy === "number" && c.altitudeAccuracy >= 0)) &&
    (c.heading === null ||
      (typeof c.heading === "number" &&
        Number.isFinite(c.heading) &&
        c.heading >= 0 &&
        c.heading < 360)) &&
    (c.speed === null ||
      (typeof c.speed === "number" && Number.isFinite(c.speed) && c.speed >= 0))
  );
}

class GeolocationServiceClass {
  private requestInFlight = false;
  private abortController: AbortController | null = null;

  private getErrorContext(error: unknown): { code?: unknown; message?: string } {
    if (!error || typeof error !== "object") return {};
    const candidate = error as { code?: unknown };
    return {
      code: candidate.code,
      message: extractErrorMessage(error, "") || undefined,
    };
  }

  private createGeolocationError(code: GeolocationErrorCode, message: string): Error {
    const error = new Error(message) as Error & { code?: GeolocationErrorCode };
    error.code = code;
    return error;
  }

  private isSecureRuntime(): boolean {
    if (typeof window === "undefined") return false;
    if (window.isSecureContext) return true;
    const host = window.location.hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  }

  private isInsecureContextError(error: unknown): boolean {
    const message = extractErrorMessage(error, "").toLowerCase();
    return (
      message.includes("secure origin") ||
      message.includes("secure context") ||
      message.includes("only secure")
    );
  }

  private isMobileDevice(): boolean {
    return (
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0
    );
  }

  private positionToCoords(
    position: GeolocationPosition,
  ): GeolocationCoords | null {
    const raw = position?.coords;
    if (!raw) return null;
    const coords: GeolocationCoords = {
      latitude: raw.latitude,
      longitude: raw.longitude,
      accuracy: raw.accuracy,
      altitude: raw.altitude ?? null,
      altitudeAccuracy: raw.altitudeAccuracy ?? null,
      heading: raw.heading ?? null,
      speed: raw.speed ?? null,
      timestamp:
        typeof position.timestamp === "number" &&
        Number.isFinite(position.timestamp) &&
        position.timestamp > 0
          ? position.timestamp
          : Date.now(),
    };
    return hasValidCoords(coords) ? coords : null;
  }

  getCachedLocation(): GeolocationResult | null {
    try {
      const cached = localStorage.getItem(GEOLOCATION_RUNTIME.cacheKey);
      if (!cached) return null;

      const data = JSON.parse(cached) as {
        result?: GeolocationResult;
        timestamp?: number;
      };
      const result = data?.result;
      const timestamp = data?.timestamp;

      if (
        !result ||
        !hasValidCoords(result.coords) ||
        (result.source !== "gps" &&
          result.source !== "ip" &&
          result.source !== "cache") ||
        typeof timestamp !== "number" ||
        !Number.isFinite(timestamp)
      ) {
        localStorage.removeItem(GEOLOCATION_RUNTIME.cacheKey);
        return null;
      }

      const ageMs = Date.now() - timestamp;
      if (ageMs < 0 || ageMs > GEOLOCATION_RUNTIME.cacheTtlMs) {
        localStorage.removeItem(GEOLOCATION_RUNTIME.cacheKey);
        return null;
      }

      // isHighAccuracy gravado não é prova: recalcula da accuracy.
      return {
        coords: result.coords,
        source: "cache",
        isHighAccuracy:
          result.coords.accuracy <
          GEOLOCATION_RUNTIME.highAccuracyThresholdMeters,
      };
    } catch {
      // Cache ilegível/envenenado não fica para a próxima leitura.
      try {
        localStorage.removeItem(GEOLOCATION_RUNTIME.cacheKey);
      } catch {
        // storage indisponível: nada a limpar
      }
      return null;
    }
  }

  private setCachedLocation(result: GeolocationResult): void {
    if (!hasValidCoords(result.coords)) return;
    try {
      localStorage.setItem(
        GEOLOCATION_RUNTIME.cacheKey,
        JSON.stringify({ result, timestamp: Date.now() }),
      );
    } catch (error) {
      logger.debug("[GeolocationService] Cache persist skipped", error);
    }
  }

  private async singleGPSAttempt(
    highAccuracy: boolean,
    timeout: number,
    maxAge: number,
  ): Promise<GeolocationCoords> {
    return new Promise((resolve, reject) => {
      if (typeof navigator.geolocation?.getCurrentPosition !== "function") {
        reject(this.createGeolocationError("NOT_SUPPORTED", "Geolocation is not supported"));
        return;
      }

      const safetyTimer = window.setTimeout(() => {
        reject(
          this.createGeolocationError(
            "POSITION_UNAVAILABLE",
            `Safety timeout after ${timeout + GEOLOCATION_RUNTIME.safetyTimeoutBufferMs}ms`,
          ),
        );
      }, timeout + GEOLOCATION_RUNTIME.safetyTimeoutBufferMs);

      navigator.geolocation.getCurrentPosition(
        (position) => {
          window.clearTimeout(safetyTimer);
          const coords = this.positionToCoords(position);
          if (!coords) {
            reject(
              this.createGeolocationError(
                "POSITION_UNAVAILABLE",
                "Browser returned an unproven position.",
              ),
            );
            return;
          }
          resolve(coords);
        },
        (error) => {
          window.clearTimeout(safetyTimer);
          reject(error);
        },
        { enableHighAccuracy: highAccuracy, timeout, maximumAge: maxAge },
      );
    });
  }

  private async getGPSLocation(options: GeolocationOptions): Promise<GeolocationCoords | null> {
    const {
      timeout = GEOLOCATION_RUNTIME.requestTimeoutMs,
      maxRetries = 3,
      onProgress,
      gpsMode = "adaptive",
    } = options;
    const isMobile = this.isMobileDevice();

    const attempts = gpsMode === "precise"
      ? [{ highAccuracy: true, timeout, maxAge: 0, label: "precise" }]
      : isMobile
        ? [
            {
              highAccuracy: false,
              timeout: GEOLOCATION_RUNTIME.mobileFastTimeoutMs,
              maxAge: GEOLOCATION_RUNTIME.mobileFastMaximumAgeMs,
              label: "mobile-fast",
            },
            { highAccuracy: true, timeout, maxAge: 0, label: "mobile-precise" },
            {
              highAccuracy: false,
              timeout: timeout + GEOLOCATION_RUNTIME.fallbackTimeoutExtensionMs,
              maxAge: 0,
              label: "mobile-fallback",
            },
          ]
        : [
            { highAccuracy: true, timeout, maxAge: 0, label: "desktop-precise" },
            {
              highAccuracy: false,
              timeout: timeout + GEOLOCATION_RUNTIME.fallbackTimeoutExtensionMs,
              maxAge: GEOLOCATION_RUNTIME.desktopFallbackMaximumAgeMs,
              label: "desktop-fallback",
            },
          ];

    const attemptCount = Math.min(attempts.length, Math.max(0, maxRetries));
    for (let index = 0; index < attemptCount; index += 1) {
      const attempt = attempts[index];
      try {
        onProgress?.(index + 1, attemptCount);
        return await this.singleGPSAttempt(
          attempt.highAccuracy,
          attempt.timeout,
          attempt.maxAge,
        );
      } catch (error: unknown) {
        const context = this.getErrorContext(error);
        if (isGeolocationPermissionDeniedError(error)) {
          logger.info(`[GeolocationService] ${attempt.label} denied`, context);
        } else {
          logger.warn(`[GeolocationService] ${attempt.label} failed`, context);
        }

        if (this.isInsecureContextError(error)) {
          throw this.createGeolocationError(
            "INSECURE_CONTEXT",
            "Automatic location requires HTTPS or localhost.",
          );
        }

        if (isGeolocationPermissionDeniedError(error)) {
          throw this.createGeolocationError(
            "PERMISSION_DENIED",
            "Location permission denied by browser.",
          );
        }

        if (index < attemptCount - 1) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, GEOLOCATION_RUNTIME.retryDelayMs),
          );
        }
      }
    }

    return null;
  }

  private async getLocationFromIP(signal?: AbortSignal): Promise<GeolocationCoords | null> {
    try {
      // Provedor externo: mesma barreira dos demais geo-IP do app
      // (fetchJsonBounded — sem credenciais, sem redirect, teto por
      // stream). O fetch cru anterior lia o corpo inteiro sem teto e
      // seguia redirect; o sinal do chamador segue valendo, combinado
      // com o timeout do fallback dentro do helper.
      const response = await fetchJsonBounded<{
        latitude?: unknown;
        longitude?: unknown;
      }>("https://ipapi.co/json/", {
        timeoutMs: GEOLOCATION_RUNTIME.ipFallbackTimeoutMs,
        signal,
      });
      if (!response.ok || !response.data) throw new Error("IP geolocation failed");

      const data = response.data;
      // Sem Number(): null/"" virariam 0 e string viraria coordenada.
      const { latitude, longitude } = data;
      if (
        typeof latitude !== "number" ||
        typeof longitude !== "number" ||
        !hasValidCoordinates({ latitude, longitude })
      ) {
        throw new Error("Invalid IP geolocation payload");
      }

      return {
        latitude,
        longitude,
        accuracy: GEOLOCATION_RUNTIME.ipFallbackAccuracyMeters,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
        timestamp: Date.now(),
      };
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        logger.warn("[GeolocationService] IP geolocation failed", error);
      }
      return null;
    }
  }

  async checkPermission(): Promise<PermissionState | "unknown"> {
    if (!("permissions" in navigator) || !("geolocation" in navigator)) {
      return "unknown";
    }
    try {
      const result = await navigator.permissions.query({ name: "geolocation" as PermissionName });
      return result.state;
    } catch {
      return "unknown";
    }
  }

  async getCurrentLocation(options: GeolocationOptions = {}): Promise<GeolocationResult> {
    const {
      useCache = true,
      forcePrompt = false,
      allowIpFallback = true,
    } = options;

    if (this.requestInFlight) {
      throw new Error("Location request already in progress");
    }

    this.requestInFlight = true;
    this.abortController = new AbortController();

    try {
      if (typeof navigator.geolocation?.getCurrentPosition !== "function") {
        throw this.createGeolocationError(
          "NOT_SUPPORTED",
          "Geolocation is not supported in this browser.",
        );
      }
      if (!this.isSecureRuntime()) {
        throw this.createGeolocationError(
          "INSECURE_CONTEXT",
          "Automatic location requires HTTPS or localhost. Provide address manually.",
        );
      }

      if (useCache && !forcePrompt) {
        const cached = this.getCachedLocation();
        if (cached) {
          void this.updateLocationInBackground(options);
          return cached;
        }
      }

      let coords: GeolocationCoords | null = null;
      let source: GeolocationResult["source"] | null = null;

      try {
        coords = await this.getGPSLocation(options);
        if (coords) source = "gps";
      } catch (error: unknown) {
        const code = getGeolocationErrorCode(error);
        if (code === "INSECURE_CONTEXT" || code === "PERMISSION_DENIED") throw error;
        logger.warn("[GeolocationService] GPS failed", this.getErrorContext(error));
      }

      if (!coords && allowIpFallback) {
        coords = await this.getLocationFromIP(this.abortController.signal);
        if (coords) source = "ip";
      }

      if (!coords || !hasValidCoords(coords)) {
        throw this.createGeolocationError("POSITION_UNAVAILABLE", "Could not determine location.");
      }

      const result: GeolocationResult = {
        coords,
        source: source ?? "gps",
        isHighAccuracy:
          coords.accuracy < GEOLOCATION_RUNTIME.highAccuracyThresholdMeters,
      };
      this.setCachedLocation(result);
      return result;
    } finally {
      this.requestInFlight = false;
      this.abortController = null;
    }
  }

  watchLocation(
    onSuccess: (coords: GeolocationCoords) => void,
    onError?: (error: unknown) => void,
    options: GeolocationWatchOptions = {},
  ): number | null {
    if (typeof navigator.geolocation?.watchPosition !== "function") {
      onError?.(this.createGeolocationError("NOT_SUPPORTED", "Geolocation is not supported"));
      return null;
    }

    return navigator.geolocation.watchPosition(
      (position) => {
        const coords = this.positionToCoords(position);
        if (!coords) {
          onError?.(
            this.createGeolocationError(
              "POSITION_UNAVAILABLE",
              "Browser returned an unproven position.",
            ),
          );
          return;
        }
        const result: GeolocationResult = {
          coords,
          source: "gps",
          isHighAccuracy:
            coords.accuracy < GEOLOCATION_RUNTIME.highAccuracyThresholdMeters,
        };
        this.setCachedLocation(result);
        onSuccess(coords);
      },
      (error) => onError?.(error),
      {
        enableHighAccuracy: options.enableHighAccuracy ?? true,
        timeout: options.timeout ?? GEOLOCATION_RUNTIME.requestTimeoutMs,
        maximumAge: options.maximumAge ?? GEOLOCATION_RUNTIME.watchMaximumAgeMs,
      },
    );
  }

  clearWatch(watchId: number | null): void {
    if (
      watchId == null ||
      typeof navigator.geolocation?.clearWatch !== "function"
    )
      return;
    navigator.geolocation.clearWatch(watchId);
  }

  private async updateLocationInBackground(options: GeolocationOptions): Promise<void> {
    try {
      await new Promise((resolve) =>
        window.setTimeout(resolve, GEOLOCATION_RUNTIME.backgroundRefreshDelayMs),
      );
      const coords = await this.getGPSLocation(options);
      if (!coords) return;
      this.setCachedLocation({
        coords,
        source: "gps",
        isHighAccuracy:
          coords.accuracy < GEOLOCATION_RUNTIME.highAccuracyThresholdMeters,
      });
    } catch (error) {
      logger.debug("[GeolocationService] Background cache refresh failed", error);
    }
  }

  clearCache(): void {
    localStorage.removeItem(GEOLOCATION_RUNTIME.cacheKey);
  }

  abort(): void {
    this.abortController?.abort();
    this.abortController = null;
    this.requestInFlight = false;
  }
}

export const GeolocationService = new GeolocationServiceClass();
