import { EntityStatus } from "@/shared/types/enums";
import { MAP_DEFAULT_CENTER_LNGLAT, MAP_DEFAULT_ZOOM } from "../../config/defaultCoordinates";
import type { MapMarker } from "../../types/core";

export { readMapState, writeMapState } from "../../runtime/mapRuntimeState";

export interface CircleArea {
  center: [number, number];
  radiusMeters: number;
}

export const DEFAULT_CENTER: [number, number] = MAP_DEFAULT_CENTER_LNGLAT;
export { MAP_DEFAULT_ZOOM as DEFAULT_ZOOM };

interface ClusterRenderMarker {
  id: string;
  type: "cluster";
  coordinates: { latitude: number; longitude: number };
  title: string;
  status: typeof EntityStatus.ACTIVE;
  metadata: {
    isCluster: true;
    pointCount: number;
    clusterId: number;
  };
}

export type RenderMarker = MapMarker | ClusterRenderMarker;

// Sem protótipo: tipo "constructor"/"__proto__" nunca vira chave de camada.
export const MARKER_TYPE_TO_LAYER: Partial<Record<string, string>> = Object.assign(
  Object.create(null) as Record<string, string>,
  {
    business: "businesses",
    service: "services",
    classified: "classifieds",
    event: "events",
    alert: "alerts",
    professional: "professionals",
    tourist_point: "tourist_points",
    driver: "mobility",
    ride: "mobility",
  },
);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUsableKey(key: unknown): key is string {
  return typeof key === "string" && key.trim().length > 0;
}

/**
 * Leitura fail-closed da visibilidade de camada: chave ausente é `undefined`
 * (o chamador decide o default de camada nova), mas chave presente com valor
 * não-boolean ("false", 0, null) é `false` — nunca cai no default visível
 * nem é coagida para visível.
 */
export function getRecordBoolean(
  source: Record<string, boolean>,
  key: string,
): boolean | undefined {
  if (!isPlainRecord(source) || !isUsableKey(key)) return undefined;
  if (!Object.prototype.hasOwnProperty.call(source, key)) return undefined;
  const value: unknown = source[key];
  return typeof value === "boolean" ? value : false;
}

/**
 * Escrita fail-closed: só entradas booleanas sobrevivem, chave em branco não
 * cria camada fantasma e valor não-boolean grava `false` (oculto), nunca
 * visível por coerção.
 */
export function setRecordBoolean(
  source: Record<string, boolean>,
  key: string,
  value: boolean,
): Record<string, boolean> {
  const entries: [string, boolean][] = isPlainRecord(source)
    ? Object.entries(source).filter(
        (entry): entry is [string, boolean] =>
          isUsableKey(entry[0]) && typeof entry[1] === "boolean",
      )
    : [];
  if (!isUsableKey(key)) return Object.fromEntries(entries);
  const safeValue = typeof value === "boolean" ? value : false;
  const existing = entries.findIndex(([entryKey]) => entryKey === key);
  if (existing >= 0) entries[existing] = [key, safeValue];
  else entries.push([key, safeValue]);
  return Object.fromEntries(entries);
}

function isProvenCoordinate(latitude: unknown, longitude: unknown): boolean {
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180 &&
    // 0,0 é a sentinela de "sem coordenada", nunca a posição do usuário/cluster.
    !(latitude === 0 && longitude === 0)
  );
}

/**
 * Marcador sintético "Você está aqui": só existe com coordenada WGS84
 * provada. Coordenada inválida retorna `null` (sem marcador), nunca um
 * marcador afirmando posição não provada.
 */
export function createUserLocationMarker(
  coordinates: { latitude: number; longitude: number },
  label?: string,
): MapMarker | null {
  if (!isPlainRecord(coordinates)) return null;
  const { latitude, longitude } = coordinates;
  if (!isProvenCoordinate(latitude, longitude)) return null;
  const title =
    typeof label === "string" && label.trim() ? label.trim() : "Você está aqui";
  // This helper builds synthetic runtime markers, not projected domain entities.
  // eslint-disable-next-line maps/no-manual-entity-projection
  return {
    id: "user-location",
    type: "user_location" as const,
    coordinates: { latitude, longitude },
    title,
    status: EntityStatus.ACTIVE,
    metadata: { isUserLocation: true },
  };
}

/**
 * Marcador sintético de cluster: só com id inteiro, contagem inteira >= 2
 * (cluster de 0/1 item é contagem inventada) e coordenada WGS84 provada.
 */
export function createClusterRenderMarker(
  clusterId: number,
  pointCount: number,
  coordinates: [number, number],
): RenderMarker | null {
  if (!Number.isInteger(clusterId) || clusterId < 0) return null;
  if (!Number.isInteger(pointCount) || pointCount < 2) return null;
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
  const [longitude, latitude] = coordinates;
  if (!isProvenCoordinate(latitude, longitude)) return null;
  // Clusters are synthetic map UI markers and do not originate from entity projection.
  const marker = {
    id: `cluster-${clusterId}`,
    type: "cluster" as const,
    title: `${pointCount} itens`,
    status: EntityStatus.ACTIVE,
    metadata: {
      isCluster: true,
      pointCount,
      clusterId,
    },
  } as RenderMarker;

  marker.coordinates = { latitude, longitude };
  return marker;
}
