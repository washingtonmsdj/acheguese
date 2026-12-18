/**
 * useMapClustering - Hook para clustering de marcadores no mapa
 * 
 * Gerencia clustering automático baseado em zoom e viewport.
 * 
 * @module core/maps/hooks
 */

import { useMemo } from 'react';
import { ClusteringService, hasValidMarkerCoordinates } from '../services/ClusteringService';
import type { MapMarker, BoundingBox } from '../types/core';
import type { ClusterPoint } from '../services/ClusteringService';

export interface UseMapClusteringOptions {
  markers: MapMarker[];
  bounds: BoundingBox | null;
  zoom: number;
  enabled?: boolean;
  radius?: number;
  maxZoom?: number;
  minPoints?: number;
}

export interface UseMapClusteringResult {
  clusters: ClusterPoint[];
  isReady: boolean;
}

/**
 * Hook para clustering de marcadores no mapa
 * 
 * @example
 * ```tsx
 * const { clusters, isReady } = useMapClustering({
 *   markers: allMarkers,
 *   bounds: mapBounds,
 *   zoom: mapZoom,
 *   enabled: true
 * });
 * 
 * // Renderizar clusters no mapa
 * clusters.forEach(cluster => {
 *   if (cluster.properties.cluster) {
 *     // Renderizar cluster
 *     renderCluster(cluster);
 *   } else {
 *     // Renderizar marcador individual
 *     renderMarker(cluster.properties.marker);
 *   }
 * });
 * ```
 */
export function useMapClustering(options: UseMapClusteringOptions): UseMapClusteringResult {
  const {
    markers,
    bounds,
    zoom,
    enabled = true,
    radius = 60,
    maxZoom = 16,
    minPoints = 2,
  } = options;

  // Instância própria por mapa: o singleton global fazia mapas simultâneos
  // (ex.: principal + mini) trocarem/apagarem os clusters um do outro.
  // Derivação síncrona: trocar marcadores reflete no mesmo render, sem o
  // cluster stale que o load em useEffect apresentava até o efeito rodar.
  const service = useMemo(() => {
    const instance = new ClusteringService();
    if (enabled) instance.load(markers, { radius, maxZoom, minPoints });
    return instance;
  }, [enabled, markers, radius, maxZoom, minPoints]);

  const isReady = enabled && service.hasMarkers();

  // Obter clusters para o viewport atual
  const clusters = useMemo(() => {
    if (!isReady || !bounds) {
      // Retornar marcadores individuais sem clustering
      // ✅ SSOT: Filtrar marcadores com coordenadas válidas (WGS84)
      return markers
        .filter(hasValidMarkerCoordinates)
        .map((marker, index) => ({
          type: 'Feature' as const,
          id: index,
          properties: {
            cluster: false,
            marker,
          },
          geometry: {
            type: 'Point' as const,
            coordinates: [
              marker.coordinates.longitude,
              marker.coordinates.latitude,
            ] as [number, number],
          },
        }));
    }

    return service.getClusters(bounds, zoom);
  }, [isReady, bounds, zoom, markers, service]);

  return {
    clusters,
    isReady,
  };
}

