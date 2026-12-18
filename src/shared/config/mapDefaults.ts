type PublicEnv = Partial<Record<string, string>>;

export type SharedBoundingBox = [number, number, number, number];

export interface SharedCoordinates {
  latitude: number;
  longitude: number;
}

const publicEnv = ((import.meta as ImportMeta & { env?: PublicEnv }).env ?? {}) as PublicEnv;

export interface MapDefaultsLocation {
  readonly city: string;
  readonly region: string;
  readonly country: string;
}

export interface MapDefaults {
  readonly coordinates: SharedCoordinates;
  readonly centerLngLat: [number, number];
  readonly bounds: SharedBoundingBox;
  readonly zoom: number;
  readonly location: MapDefaultsLocation;
}

const FALLBACK_LATITUDE = -14.235;
const FALLBACK_LONGITUDE = -51.9253;
const FALLBACK_BOUNDS_DELTA = 0.15;
const FALLBACK_ZOOM = 13;
/** MapLibre's own default ceiling; a configured zoom beyond it is not provable. */
const MAX_ZOOM = 22;

/**
 * Strict decimal only: `Number(" ") === 0` and `Number("0x10") === 16` would
 * otherwise turn blank/hex env values into an asserted map center.
 */
// Decimal estrito sem regex de quantificador aninhado: sinal opcional,
// mantissa com dígitos (ponto opcional) e expoente opcional.
function isStrictDecimal(value: string): boolean {
  const unsigned =
    value.startsWith("+") || value.startsWith("-") ? value.slice(1) : value;
  const [mantissa, exponent, ...extra] = unsigned.split(/[eE]/);
  if (extra.length > 0 || mantissa === undefined) return false;
  if (exponent !== undefined) {
    const expDigits =
      exponent.startsWith("+") || exponent.startsWith("-")
        ? exponent.slice(1)
        : exponent;
    if (!/^\d+$/.test(expDigits)) return false;
  }
  const [integer, fraction, ...dotExtra] = mantissa.split(".");
  if (dotExtra.length > 0) return false;
  const hasInteger = integer !== undefined && /^\d+$/.test(integer);
  const hasFraction = fraction !== undefined && /^\d+$/.test(fraction);
  if (fraction === undefined) return hasInteger;
  // "1." e ".5" são decimais; "." sozinho não é.
  return (hasInteger || integer === "") && (hasFraction || fraction === "") &&
    (hasInteger || hasFraction);
}

function parseStrictNumber(value: string | undefined): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!isStrictDecimal(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseLabel(value: string | undefined, fallback: string): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed || /^(undefined|null)$/i.test(trimmed)) return fallback;
  return trimmed;
}

/**
 * Fail-closed SSOT for the map's default territory: the configured center is
 * only asserted as a proven WGS84 pair (both axes present, in range, never
 * the 0,0 sentinel); anything else falls back to the whole default pair
 * instead of mixing one configured axis with one default axis. Bounds are
 * always ordered and clamped to WGS84, zoom stays in MapLibre's range, and
 * blank/sentinel labels never assert an empty territory.
 */
export function resolveMapDefaults(env: PublicEnv): MapDefaults {
  const latitude = parseStrictNumber(env.VITE_DEFAULT_MAP_LATITUDE);
  const longitude = parseStrictNumber(env.VITE_DEFAULT_MAP_LONGITUDE);
  const pairProven =
    latitude !== null &&
    longitude !== null &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180 &&
    !(latitude === 0 && longitude === 0);
  const centerLatitude = pairProven ? latitude : FALLBACK_LATITUDE;
  const centerLongitude = pairProven ? longitude : FALLBACK_LONGITUDE;

  const parsedDelta = parseStrictNumber(env.VITE_DEFAULT_MAP_BOUNDS_DELTA);
  const boundsDelta =
    parsedDelta !== null && parsedDelta > 0 && parsedDelta <= 180
      ? parsedDelta
      : FALLBACK_BOUNDS_DELTA;

  const parsedZoom = parseStrictNumber(env.VITE_DEFAULT_MAP_ZOOM);
  const zoom =
    parsedZoom !== null && parsedZoom >= 0 && parsedZoom <= MAX_ZOOM
      ? parsedZoom
      : FALLBACK_ZOOM;

  const launchCityName = parseLabel(env.VITE_LAUNCH_CITY_NAME, "Território inicial");
  const launchState = parseLabel(env.VITE_LAUNCH_STATE, "").toUpperCase();

  return Object.freeze({
    coordinates: Object.freeze({ latitude: centerLatitude, longitude: centerLongitude }),
    centerLngLat: Object.freeze([centerLongitude, centerLatitude]) as [number, number],
    bounds: Object.freeze([
      Math.max(-180, centerLongitude - boundsDelta),
      Math.max(-90, centerLatitude - boundsDelta),
      Math.min(180, centerLongitude + boundsDelta),
      Math.min(90, centerLatitude + boundsDelta),
    ]) as SharedBoundingBox,
    zoom,
    location: Object.freeze({
      city: parseLabel(env.VITE_DEFAULT_MAP_CITY, launchCityName),
      region: parseLabel(env.VITE_DEFAULT_MAP_REGION, launchState).toUpperCase(),
      country: parseLabel(env.VITE_DEFAULT_MAP_COUNTRY, "Brasil"),
    }),
  });
}

const resolvedDefaults = resolveMapDefaults(publicEnv);

/**
 * Canonical OpenFreeMap vector TileJSON endpoint used by the hosted styles.
 * Keeping this beside the style URLs lets performance preloads reuse the same
 * map-provider SSOT instead of hardcoding provider internals in bootstrap code.
 */
export const OPENFREEMAP_TILEJSON_URL = "https://tiles.openfreemap.org/planet";

export const MAP_TILE_STYLES = {
  streets: {
    name: "openfreemap",
    styleUrl: "https://tiles.openfreemap.org/styles/positron",
    attribution: '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',
  },
  light: {
    name: "openfreemap-light",
    styleUrl: "https://tiles.openfreemap.org/styles/positron",
    attribution: '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',
  },
  dark: {
    name: "carto-dark-matter",
    styleUrl: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
    attribution: '&copy; <a href="https://carto.com">CARTO</a> &copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',
  },
  satellite: {
    name: "openfreemap",
    styleUrl: "https://tiles.openfreemap.org/styles/positron",
    attribution: '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',
  },
  hybrid: {
    name: "openfreemap",
    styleUrl: "https://tiles.openfreemap.org/styles/positron",
    attribution: '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',
  },
  terrain: {
    name: "openfreemap",
    styleUrl: "https://tiles.openfreemap.org/styles/positron",
    attribution: '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',
  },
} as const;

export const DEFAULT_TILE_STYLE = MAP_TILE_STYLES.streets;

/**
 * Read limits shared by the map-backed listing services. Keeping these in
 * the map configuration prevents each layer from silently inventing a new
 * operational ceiling.
 */
export const MAP_QUERY_LIMITS = {
  classifieds: { defaultLimit: 100, maxLimit: 200 },
  business: { defaultLimit: 100, maxLimit: 200 },
  gastronomy: { defaultLimit: 100, maxLimit: 200 },
  services: { defaultLimit: 100, maxLimit: 200 },
} as const;

export const MAP_DEFAULT_COORDINATES: SharedCoordinates = resolvedDefaults.coordinates;

export const MAP_DEFAULT_CENTER_LNGLAT: [number, number] = resolvedDefaults.centerLngLat;

export const MAP_DEFAULT_BOUNDS: SharedBoundingBox = resolvedDefaults.bounds;

export const MAP_DEFAULT_ZOOM = resolvedDefaults.zoom;

export const MAP_DEFAULT_LOCATION: MapDefaultsLocation = resolvedDefaults.location;
