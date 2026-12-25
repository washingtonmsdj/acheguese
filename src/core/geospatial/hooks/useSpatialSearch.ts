/**
 * useSpatialSearch - Hook para busca espacial
 * 
 * Permite buscar entidades por:
 * - Raio de distância
 * - Bounding box (viewport)
 * - Busca híbrida (raio + território)
 * 
 * @module core/geospatial/hooks
 */

import { useQuery } from '@tanstack/react-query';
import { spatialSearchService } from '../services/SpatialSearchService';
import type {
  EntityType,
  SearchByRadiusInput,
  SearchByBoundsInput,
  SearchHybridInput,
  SpatialSearchResult,
} from '../services/SpatialSearchService';


// ============================================
// VALIDAÇÃO FAIL-CLOSED (onda 327B)
// Coordenada só WGS84 provada (0,0 é sentinela, não posição); raio/limite/
// território/entidade inválidos nunca viram busca nem default inventado —
// a query falha com erro honesto (erro ≠ vazio) sem chamar o serviço.
// `enabled: false` desabilita; valor malformado não habilita busca.
// ============================================

const ENTITY_TYPES: ReadonlySet<string> = new Set([
  'business', 'classified', 'event', 'alert', 'tourist_point',
]);

function invalid(reason: string): Error {
  return new Error(`Busca espacial inválida: ${reason}`);
}

function assertCenter(center: unknown): void {
  const c = center as { latitude?: unknown; longitude?: unknown } | null;
  if (
    !c || typeof c !== 'object' ||
    typeof c.latitude !== 'number' || typeof c.longitude !== 'number' ||
    !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) ||
    c.latitude < -90 || c.latitude > 90 ||
    c.longitude < -180 || c.longitude > 180 ||
    (c.latitude === 0 && c.longitude === 0)
  ) {
    throw invalid('centro sem coordenada WGS84 provada');
  }
}

function assertRadius(radiusKm: unknown): void {
  if (typeof radiusKm !== 'number' || !Number.isFinite(radiusKm) || radiusKm <= 0) {
    throw invalid('raio deve ser número positivo');
  }
}

function assertEntityType(entityType: unknown): void {
  if (typeof entityType !== 'string' || !ENTITY_TYPES.has(entityType)) {
    throw invalid('tipo de entidade desconhecido');
  }
}

function assertLimit(limit: unknown): void {
  if (limit !== undefined && (!Number.isInteger(limit) || (limit as number) < 1)) {
    throw invalid('limit deve ser inteiro positivo');
  }
}

function assertOffset(offset: unknown): void {
  if (offset !== undefined && (!Number.isInteger(offset) || (offset as number) < 0)) {
    throw invalid('offset deve ser inteiro não-negativo');
  }
}

function assertLocationId(locationId: unknown): void {
  if (locationId !== undefined &&
      (typeof locationId !== 'string' || locationId.trim() === '')) {
    throw invalid('locationId em branco');
  }
}

function normalizeLocationIds(locationIds: unknown): string[] | undefined {
  if (locationIds === undefined) return undefined;
  if (!Array.isArray(locationIds) ||
      locationIds.some((id) => typeof id !== 'string' || id.trim() === '')) {
    throw invalid('locationIds deve ser lista de territórios provados');
  }
  return [...new Set(locationIds as string[])];
}

function assertBounds(bounds: unknown): void {
  const b = bounds as Record<string, unknown> | null;
  const ok = b && typeof b === 'object' &&
    (['west', 'south', 'east', 'north'] as const).every(
      (k) => typeof b[k] === 'number' && Number.isFinite(b[k] as number),
    ) &&
    (b.west as number) >= -180 && (b.east as number) <= 180 &&
    (b.south as number) >= -90 && (b.north as number) <= 90 &&
    (b.west as number) < (b.east as number) &&
    (b.south as number) < (b.north as number);
  if (!ok) throw invalid('bounds sem caixa WGS84 provada');
}

/** enabled malformado (ex.: "false") não pode habilitar a busca. */
function assertEnabled(enabled: unknown): void {
  if (enabled !== undefined && typeof enabled !== 'boolean') {
    throw invalid('enabled deve ser booleano');
  }
}

// ============================================
// BUSCA POR RAIO
// ============================================

export interface UseSpatialSearchByRadiusOptions {
  center: { latitude: number; longitude: number };
  radiusKm: number;
  entityType: EntityType;
  locationId?: string;
  limit?: number;
  offset?: number;
  enabled?: boolean;
}

/**
 * Hook para buscar entidades dentro de um raio específico
 * 
 * @example
 * ```tsx
 * const { data: businesses, isLoading } = useSpatialSearchByRadius({
 *   center: { latitude: -12.9714, longitude: -38.5014 },
 *   radiusKm: 2,
 *   entityType: 'business',
 *   limit: 20
 * });
 * ```
 */
export function useSpatialSearchByRadius(options: UseSpatialSearchByRadiusOptions) {
  return useQuery({
    queryKey: [
      'spatial-search',
      'radius',
      options.entityType,
      options.center?.latitude,
      options.center?.longitude,
      options.radiusKm,
      options.locationId,
      options.limit,
      options.offset,
    ],
    queryFn: async (): Promise<SpatialSearchResult[]> => {
      assertEnabled(options.enabled);
      assertCenter(options.center);
      assertRadius(options.radiusKm);
      assertEntityType(options.entityType);
      assertLocationId(options.locationId);
      assertLimit(options.limit);
      assertOffset(options.offset);
      return await spatialSearchService.searchByRadius({
        center: options.center,
        radiusKm: options.radiusKm,
        entityType: options.entityType,
        locationId: options.locationId,
        limit: options.limit,
        offset: options.offset,
      });
    },
    enabled: options.enabled !== false,
    staleTime: 1000 * 60 * 5, // 5 minutos
  });
}

// ============================================
// BUSCA POR BOUNDING BOX
// ============================================

export interface UseSpatialSearchByBoundsOptions {
  bounds: {
    west: number;
    south: number;
    east: number;
    north: number;
  };
  entityType: EntityType;
  locationId?: string;
  limit?: number;
  enabled?: boolean;
}

/**
 * Hook para buscar entidades dentro de um bounding box (viewport do mapa)
 * 
 * @example
 * ```tsx
 * const { data: markers } = useSpatialSearchByBounds({
 *   bounds: { west: -38.52, south: -12.98, east: -38.48, north: -12.96 },
 *   entityType: 'business',
 *   limit: 100
 * });
 * ```
 */
export function useSpatialSearchByBounds(options: UseSpatialSearchByBoundsOptions) {
  return useQuery({
    queryKey: [
      'spatial-search',
      'bounds',
      options.entityType,
      options.bounds?.west,
      options.bounds?.south,
      options.bounds?.east,
      options.bounds?.north,
      options.locationId,
      options.limit,
    ],
    queryFn: async (): Promise<SpatialSearchResult[]> => {
      assertEnabled(options.enabled);
      assertBounds(options.bounds);
      assertEntityType(options.entityType);
      assertLocationId(options.locationId);
      assertLimit(options.limit);
      return await spatialSearchService.searchByBounds({
        bounds: options.bounds,
        entityType: options.entityType,
        locationId: options.locationId,
        limit: options.limit,
      });
    },
    enabled: options.enabled !== false,
    staleTime: 1000 * 60 * 2, // 2 minutos (viewport muda frequentemente)
  });
}

// ============================================
// BUSCA HÍBRIDA
// ============================================

export interface UseSpatialSearchHybridOptions {
  center: { latitude: number; longitude: number };
  radiusKm: number;
  entityType: EntityType;
  locationIds?: string[];
  limit?: number;
  enabled?: boolean;
}

/**
 * Hook para busca híbrida (raio + território)
 * 
 * Entidades dentro do território aparecem primeiro, seguidas por proximidade.
 * 
 * @example
 * ```tsx
 * const { data: results } = useSpatialSearchHybrid({
 *   center: userLocation,
 *   radiusKm: 5,
 *   entityType: 'business',
 *   locationIds: ['loc-pituba', 'loc-barra'],
 *   limit: 30
 * });
 * ```
 */
export function useSpatialSearchHybrid(options: UseSpatialSearchHybridOptions) {
  return useQuery({
    queryKey: [
      'spatial-search',
      'hybrid',
      options.entityType,
      options.center?.latitude,
      options.center?.longitude,
      options.radiusKm,
      options.locationIds,
      options.limit,
    ],
    queryFn: async (): Promise<SpatialSearchResult[]> => {
      assertEnabled(options.enabled);
      assertCenter(options.center);
      assertRadius(options.radiusKm);
      assertEntityType(options.entityType);
      assertLimit(options.limit);
      return await spatialSearchService.searchHybrid({
        center: options.center,
        radiusKm: options.radiusKm,
        entityType: options.entityType,
        locationIds: normalizeLocationIds(options.locationIds),
        limit: options.limit,
      });
    },
    enabled: options.enabled !== false,
    staleTime: 1000 * 60 * 5, // 5 minutos
  });
}

// ============================================
// ENTIDADES PRÓXIMAS
// ============================================

export interface UseNearbyEntitiesOptions {
  userLocation: { latitude: number; longitude: number } | null;
  entityType: EntityType;
  radiusKm?: number;
  locationId?: string;
  limit?: number;
}

/**
 * Hook conveniente para buscar entidades próximas ao usuário
 * 
 * Automaticamente desabilitado se userLocation for null.
 * 
 * @example
 * ```tsx
 * const { coords } = useRobustGeolocation();
 * const { data: nearby } = useNearbyEntities({
 *   userLocation: coords,
 *   entityType: 'business',
 *   radiusKm: 2
 * });
 * ```
 */
export function useNearbyEntities(options: UseNearbyEntitiesOptions) {
  return useSpatialSearchByRadius({
    // Sem localização provada a query fica desabilitada — nunca busca em 0,0.
    // Defaults só quando o parâmetro está ausente; 0 explícito é inválido.
    center: options.userLocation ?? { latitude: 0, longitude: 0 },
    radiusKm: options.radiusKm === undefined ? 2 : options.radiusKm,
    entityType: options.entityType,
    locationId: options.locationId,
    limit: options.limit === undefined ? 20 : options.limit,
    enabled: options.userLocation != null,
  });
}
