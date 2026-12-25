import type { Location } from "@/core/location/types";
import { fetchJsonBounded } from "@/shared/utils/boundedJsonFetch";
import { isValidCoordinates } from "@/shared/validation/validators/common.validators";

/** GeoJSON de limite oficial é maior que JSON comum; teto dedicado. */
const OFFICIAL_BOUNDARY_MAX_BYTES = 10 * 1024 * 1024;

export interface OfficialSourceBounds {
  rings: [number, number][][];
  center: [number, number];
}

interface GeoJsonGeometry {
  type: "Polygon" | "MultiPolygon" | string;
  coordinates: unknown;
}

interface GeoJsonFeature {
  geometry?: GeoJsonGeometry | null;
  properties?: Record<string, unknown> | null;
}

interface GeoJsonFeatureCollection {
  features?: GeoJsonFeature[];
}

type OfficialSource = {
  sourceUrl: string;
  objectId: number;
};

const OFFICIAL_BOUNDARY_FETCH_TIMEOUT_MS = 7_000;
const boundaryCache = new Map<string, OfficialSourceBounds | null>();
const pendingBatches = new Map<string, Promise<Map<string, OfficialSourceBounds>>>();

function getLocationCenter(location: Location): [number, number] | null {
  const latitude = location.metadata?.center_latitude;
  const longitude = location.metadata?.center_longitude;

  if (typeof latitude !== "number" || typeof longitude !== "number" || !isValidCoordinates(latitude, longitude)) {
    return null;
  }

  return [latitude, longitude];
}

/**
 * OBJECTID só é identidade se for inteiro positivo exato: número inteiro ou
 * string decimal. `Number()` cru casava `true`→1, `"0x10"`→16 e `"1e3"`→1000,
 * ligando o limite de outro território ao pedido.
 */
function parseObjectId(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return Number.NaN;
}

function getOfficialSource(location: Location): OfficialSource | null {
  const sourceUrl = location.metadata?.source_url;
  const rawObjectId = location.metadata?.source_object_id;
  const objectId = parseObjectId(rawObjectId);

  if (
    location.metadata?.official !== true ||
    typeof sourceUrl !== "string" ||
    !sourceUrl ||
    !Number.isInteger(objectId) ||
    objectId <= 0
  ) {
    return null;
  }

  try {
    const parsed = new URL(sourceUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return { sourceUrl: parsed.toString().replace(/\/+$/, ""), objectId };
  } catch {
    return null;
  }
}

/**
 * Anel GeoJSON ([lng, lat]) só vale inteiro: ponto malformado ou fora do
 * WGS84 invalida o anel — descartar o ponto em silêncio mutilava o limite
 * oficial e o apresentava como completo.
 */
function toLatLngRing(value: unknown): [number, number][] | null {
  if (!Array.isArray(value) || value.length < 3) return null;

  const ring: [number, number][] = [];
  for (const point of value) {
    if (!Array.isArray(point) || point.length < 2) return null;
    const [longitude, latitude] = point as unknown[];
    if (!isValidCoordinates(latitude, longitude)) return null;
    ring.push([latitude as number, longitude as number]);
  }
  return ring;
}

function extractRings(geometry: GeoJsonGeometry | null | undefined): [number, number][][] {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];

  const rawRings: unknown[] =
    geometry.type === "Polygon"
      ? (geometry.coordinates as unknown[])
      : geometry.type === "MultiPolygon"
        ? (geometry.coordinates as unknown[]).flatMap((polygon) =>
            Array.isArray(polygon) && polygon.length > 0 ? polygon : [null],
          )
        : [];

  const rings: [number, number][][] = [];
  for (const rawRing of rawRings) {
    const ring = toLatLngRing(rawRing);
    // Um anel inválido rejeita a feature inteira: limite parcial nunca é
    // apresentado como o limite oficial completo do território.
    if (!ring) return [];
    rings.push(ring);
  }
  return rings;
}

function calculateCenter(rings: [number, number][][]): [number, number] | null {
  let latitudeTotal = 0;
  let longitudeTotal = 0;
  let count = 0;

  rings.forEach((ring) => {
    ring.forEach(([latitude, longitude]) => {
      latitudeTotal += latitude;
      longitudeTotal += longitude;
      count += 1;
    });
  });

  return count > 0
    ? [latitudeTotal / count, longitudeTotal / count]
    : null;
}

function readObjectId(feature: GeoJsonFeature): number | null {
  const properties = feature.properties;
  if (!properties) return null;

  for (const [key, value] of Object.entries(properties)) {
    if (key.toLowerCase() !== "objectid") continue;
    const objectId = parseObjectId(value);
    return Number.isInteger(objectId) && objectId > 0 ? objectId : null;
  }

  return null;
}

function cacheKey(sourceUrl: string, objectId: number): string {
  return `${sourceUrl}::${objectId}`;
}

async function fetchSourceBatch(
  sourceUrl: string,
  locations: Location[],
): Promise<Map<string, OfficialSourceBounds>> {
  const requested = locations
    .map((location) => ({ location, source: getOfficialSource(location) }))
    .filter(
      (entry): entry is { location: Location; source: OfficialSource } =>
        Boolean(entry.source && entry.source.sourceUrl === sourceUrl),
    );

  const uncached = requested.filter(
    ({ source }) => !boundaryCache.has(cacheKey(source.sourceUrl, source.objectId)),
  );

  if (uncached.length > 0 && typeof fetch === "function") {
    const objectIds = Array.from(
      new Set(uncached.map(({ source }) => source.objectId)),
    );
    const batchKey = `${sourceUrl}::${objectIds.sort((a, b) => a - b).join(",")}`;

    let pending = pendingBatches.get(batchKey);
    if (!pending) {
      pending = (async () => {
        const result = new Map<string, OfficialSourceBounds>();

        try {
          const url = new URL(`${sourceUrl}/query`);
          url.search = new URLSearchParams({
            where: `OBJECTID IN (${objectIds.join(",")})`,
            outFields: "OBJECTID",
            returnGeometry: "true",
            geometryPrecision: "6",
            returnZ: "false",
            returnM: "false",
            f: "geojson",
            outSR: "4326",
          }).toString();

          const response = await fetchJsonBounded<GeoJsonFeatureCollection>(
            url.toString(),
            {
              timeoutMs: OFFICIAL_BOUNDARY_FETCH_TIMEOUT_MS,
              maxBytes: OFFICIAL_BOUNDARY_MAX_BYTES,
            },
          );
          if (!response.ok || !response.data) return result;

          const payload = response.data;
          const features = payload.features ?? [];

          const seenObjectIds = new Set<number>();
          const conflictingObjectIds = new Set<number>();
          features.forEach((feature) => {
            const objectId = readObjectId(feature);
            if (objectId === null) return;
            const match = requested.find(
              ({ source }) => source.objectId === objectId,
            );
            if (!match) return;
            if (seenObjectIds.has(objectId)) {
              // Duas features para o mesmo OBJECTID: não escolher uma em
              // silêncio — o território cai para a cadeia BoundaryService.
              conflictingObjectIds.add(objectId);
              result.delete(match.location.id);
              boundaryCache.delete(cacheKey(sourceUrl, objectId));
              return;
            }
            if (conflictingObjectIds.has(objectId)) return;
            seenObjectIds.add(objectId);

            const rings = extractRings(feature.geometry);
            if (rings.length === 0) return;
            const center =
              getLocationCenter(match.location) ?? calculateCenter(rings);
            if (!center) return;

            const bounds = { rings, center };
            boundaryCache.set(cacheKey(sourceUrl, objectId), bounds);
            result.set(match.location.id, bounds);
          });

          uncached.forEach(({ source }) => {
            const key = cacheKey(sourceUrl, source.objectId);
            if (!boundaryCache.has(key)) boundaryCache.set(key, null);
          });
        } catch {
          // Network/source failures fall back to the BoundaryService chain.
          // Aborted requests are deliberately not negative-cached so a later
          // visit can retry the official source.
        }

        return result;
      })().finally(() => {
        pendingBatches.delete(batchKey);
      });
      pendingBatches.set(batchKey, pending);
    }

    await pending;
  }

  const result = new Map<string, OfficialSourceBounds>();
  requested.forEach(({ location, source }) => {
    const cached = boundaryCache.get(cacheKey(source.sourceUrl, source.objectId));
    if (cached) result.set(location.id, cached);
  });
  return result;
}

export async function loadOfficialFeatureServerBoundaries(
  locations: Location[],
): Promise<Map<string, OfficialSourceBounds>> {
  const sources = new Map<string, Location[]>();

  locations.forEach((location) => {
    const source = getOfficialSource(location);
    if (!source) return;
    const group = sources.get(source.sourceUrl) ?? [];
    group.push(location);
    sources.set(source.sourceUrl, group);
  });

  const batches = await Promise.all(
    Array.from(sources.entries()).map(([sourceUrl, sourceLocations]) =>
      fetchSourceBatch(sourceUrl, sourceLocations),
    ),
  );

  const result = new Map<string, OfficialSourceBounds>();
  batches.forEach((batch) => {
    batch.forEach((bounds, locationId) => result.set(locationId, bounds));
  });
  return result;
}

export async function loadOfficialFeatureServerBoundary(
  location: Location,
): Promise<OfficialSourceBounds | null> {
  const result = await loadOfficialFeatureServerBoundaries([location]);
  return result.get(location.id) ?? null;
}
