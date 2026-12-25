import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GeolocationService } from "./GeolocationService";
import { GEOLOCATION_RUNTIME } from "@/shared/config/geolocation";

const SALVADOR = { latitude: -12.9714, longitude: -38.5014 };

function position(coords: Record<string, unknown>) {
  return {
    coords: {
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      accuracy: 20,
      ...coords,
    },
    timestamp: Date.now(),
  } as GeolocationPosition;
}

function mockGeolocation(impl: Partial<Geolocation>) {
  Object.defineProperty(navigator, "geolocation", {
    value: impl,
    configurable: true,
  });
}

function mockGpsSuccess(coords: Record<string, unknown>) {
  mockGeolocation({
    getCurrentPosition: (success) => success(position(coords)),
    watchPosition: (success) => {
      success(position(coords));
      return 7;
    },
    clearWatch: vi.fn(),
  } as Geolocation);
}

const preciseNoFallback = {
  useCache: false,
  allowIpFallback: false,
  gpsMode: "precise" as const,
  maxRetries: 1,
};

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  GeolocationService.clearCache();
});

describe("GeolocationService fail-closed (onda 338B)", () => {
  it("aceita GPS provado em WGS84 e grava cache", async () => {
    mockGpsSuccess(SALVADOR);
    const result = await GeolocationService.getCurrentLocation(preciseNoFallback);
    expect(result.coords).toMatchObject(SALVADOR);
    expect(result.source).toBe("gps");
    expect(result.isHighAccuracy).toBe(true);
    expect(localStorage.getItem(GEOLOCATION_RUNTIME.cacheKey)).not.toBeNull();
  });

  it.each([
    ["sentinela 0,0", { latitude: 0, longitude: 0 }],
    ["latitude 999", { latitude: 999, longitude: -38.5 }],
    ["longitude -999", { latitude: -12.97, longitude: -999 }],
    ["NaN", { latitude: Number.NaN, longitude: -38.5 }],
    ["string", { latitude: "-12.97", longitude: -38.5 }],
    ["accuracy NaN", { ...SALVADOR, accuracy: Number.NaN }],
    ["accuracy negativa", { ...SALVADOR, accuracy: -1 }],
  ])("rejeita GPS sem prova: %s", async (_label, coords) => {
    mockGpsSuccess(coords);
    await expect(
      GeolocationService.getCurrentLocation(preciseNoFallback),
    ).rejects.toMatchObject({ code: "POSITION_UNAVAILABLE" });
    expect(localStorage.getItem(GEOLOCATION_RUNTIME.cacheKey)).toBeNull();
  });

  it("watch não entrega coordenada sem prova", () => {
    mockGpsSuccess({ latitude: 0, longitude: 0 });
    const onSuccess = vi.fn();
    const onError = vi.fn();
    GeolocationService.watchLocation(onSuccess, onError);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: "POSITION_UNAVAILABLE" }),
    );
  });

  it("cache envenenado (0,0 ou sem coords) é descartado e removido", () => {
    for (const result of [
      {
        coords: { ...{ latitude: 0, longitude: 0 }, accuracy: 10, altitude: null, altitudeAccuracy: null, heading: null, speed: null, timestamp: Date.now() },
        source: "gps",
        isHighAccuracy: true,
      },
      { source: "gps", isHighAccuracy: true },
      {
        coords: { ...SALVADOR, accuracy: 10, altitude: null, altitudeAccuracy: null, heading: null, speed: null, timestamp: Date.now() },
        source: "inventada",
        isHighAccuracy: true,
      },
    ]) {
      localStorage.setItem(
        GEOLOCATION_RUNTIME.cacheKey,
        JSON.stringify({ result, timestamp: Date.now() }),
      );
      expect(GeolocationService.getCachedLocation()).toBeNull();
      expect(localStorage.getItem(GEOLOCATION_RUNTIME.cacheKey)).toBeNull();
    }
    localStorage.setItem(GEOLOCATION_RUNTIME.cacheKey, "{json quebrado");
    expect(GeolocationService.getCachedLocation()).toBeNull();
    expect(localStorage.getItem(GEOLOCATION_RUNTIME.cacheKey)).toBeNull();
  });

  it("cache válido recalcula isHighAccuracy em vez de confiar no gravado", () => {
    localStorage.setItem(
      GEOLOCATION_RUNTIME.cacheKey,
      JSON.stringify({
        result: {
          coords: { ...SALVADOR, accuracy: 5_000, altitude: null, altitudeAccuracy: null, heading: null, speed: null, timestamp: Date.now() },
          source: "ip",
          isHighAccuracy: true,
        },
        timestamp: Date.now(),
      }),
    );
    const cached = GeolocationService.getCachedLocation();
    expect(cached?.source).toBe("cache");
    expect(cached?.isHighAccuracy).toBe(false);
  });

  it.each([
    ["latitude null (Number(null)===0)", { latitude: null, longitude: -38.5 }],
    ["latitude string", { latitude: "-12.97", longitude: -38.5 }],
    ["sentinela 0,0", { latitude: 0, longitude: 0 }],
    ["latitude 999", { latitude: 999, longitude: -38.5 }],
  ])("fallback IP sem prova não vira posição: %s", async (_label, payload) => {
    mockGeolocation({
      getCurrentPosition: (_success, error) =>
        error?.({ code: 2, message: "unavailable" } as GeolocationPositionError),
    } as Geolocation);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    await expect(
      GeolocationService.getCurrentLocation({
        useCache: false,
        gpsMode: "precise",
        maxRetries: 1,
      }),
    ).rejects.toMatchObject({ code: "POSITION_UNAVAILABLE" });
  });

  it("fallback IP com números provados é aceito como ip, sem alta precisão", async () => {
    mockGeolocation({
      getCurrentPosition: (_success, error) =>
        error?.({ code: 2, message: "unavailable" } as GeolocationPositionError),
    } as Geolocation);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(SALVADOR), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    const result = await GeolocationService.getCurrentLocation({
      useCache: false,
      gpsMode: "precise",
      maxRetries: 1,
    });
    expect(result.source).toBe("ip");
    expect(result.coords).toMatchObject(SALVADOR);
    expect(result.isHighAccuracy).toBe(false);
  });
});
