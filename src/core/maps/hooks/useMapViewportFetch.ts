/**
 * useMapViewportFetch - Busca de entidades por bounds do viewport
 *
 * Ouve mudanças de viewport e dispara fetch de entidades dentro dos bounds.
 * Debounced para evitar spam de requisições durante pan/zoom.
 * Cada camada tem um portão anti-obsoleto (`searchRequestGate`): só a
 * resposta da busca mais recente da camada é aplicada.
 *
 * SSOT: consome MapViewportService via useMapViewport.
 * Não conhece providers. Não acessa banco diretamente.
 *
 * @module core/maps/hooks
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { extractErrorMessage } from '@/shared/utils/friendlyError';
import {
  createSearchRequestGate,
  type SearchRequestGate,
} from '@/shared/utils/searchRequestGate';
import type { BoundingBox, MapLayerKey, MapMarker } from '../types/core';

/**
 * Função fetcher por camada — injetada externamente para manter SSOT.
 * Cada camada tem seu próprio fetcher (BusinessService, EventService, etc.)
 */
/**
 * Resultado honesto de uma camada: erro é exceção (nunca lista vazia),
 * lista vazia é área sem entidades e `truncated` avisa que o limite de
 * leitura cortou o resultado — a UI não pode apresentar os três iguais.
 */
export interface LayerFetchResult {
  markers: MapMarker[];
  truncated: boolean;
}

export type LayerFetcher = (bounds: BoundingBox) => Promise<LayerFetchResult>;

export interface UseMapViewportFetchOptions {
  /** Fetchers por camada */
  fetchers: Partial<Record<MapLayerKey, LayerFetcher>>;
  /** Debounce em ms (padrão: 400) */
  debounceMs?: number;
  /** Zoom mínimo para disparar fetch (padrão: 10) */
  minZoom?: number;
  /** Callback de erro */
  onError?: (layerKey: MapLayerKey, error: Error) => void;
}

export interface UseMapViewportFetchReturn {
  /** Dados por camada */
  layerData: Partial<Record<MapLayerKey, MapMarker[]>>;
  /** Camadas em loading */
  loadingLayers: Set<MapLayerKey>;
  /** Erros por camada */
  errors: Partial<Record<MapLayerKey, string>>;
  /** Camadas cujo resultado foi cortado pelo limite de leitura */
  truncatedLayers: Set<MapLayerKey>;
  /** Refetch imediato de uma camada nos últimos bounds conhecidos (reativação/retry) */
  refetchLayer: (key: MapLayerKey) => void;
  /** Disparar fetch manual com bounds */
  fetchByBounds: (bounds: BoundingBox, zoom: number) => void;
  /** Limpar dados de uma camada */
  clearLayer: (key: MapLayerKey) => void;
}

const MAP_LAYER_KEYS: MapLayerKey[] = [
  'businesses',
  'gastronomy',
  'services',
  'classifieds',
  'events',
  'alerts',
  'professionals',
  'tourist_points',
  'mobility',
  'user_location',
  'service_areas',
  'boundaries',
];

function getFetcherByKey(
  fetchers: Partial<Record<MapLayerKey, LayerFetcher>>,
  key: MapLayerKey,
): LayerFetcher | undefined {
  switch (key) {
    case 'businesses': return fetchers.businesses;
    case 'gastronomy': return fetchers.gastronomy;
    case 'services': return fetchers.services;
    case 'classifieds': return fetchers.classifieds;
    case 'events': return fetchers.events;
    case 'alerts': return fetchers.alerts;
    case 'professionals': return fetchers.professionals;
    case 'tourist_points': return fetchers.tourist_points;
    case 'mobility': return fetchers.mobility;
    case 'user_location': return fetchers.user_location;
    case 'service_areas': return fetchers.service_areas;
    case 'boundaries': return fetchers.boundaries;
    default: return undefined;
  }
}

function withLayerMarkers(
  prev: Partial<Record<MapLayerKey, MapMarker[]>>,
  key: MapLayerKey,
  markers: MapMarker[],
): Partial<Record<MapLayerKey, MapMarker[]>> {
  switch (key) {
    case 'businesses': return { ...prev, businesses: markers };
    case 'gastronomy': return { ...prev, gastronomy: markers };
    case 'services': return { ...prev, services: markers };
    case 'classifieds': return { ...prev, classifieds: markers };
    case 'events': return { ...prev, events: markers };
    case 'alerts': return { ...prev, alerts: markers };
    case 'professionals': return { ...prev, professionals: markers };
    case 'tourist_points': return { ...prev, tourist_points: markers };
    case 'mobility': return { ...prev, mobility: markers };
    case 'user_location': return { ...prev, user_location: markers };
    case 'service_areas': return { ...prev, service_areas: markers };
    case 'boundaries': return { ...prev, boundaries: markers };
    default: return prev;
  }
}

function withoutLayerData(
  prev: Partial<Record<MapLayerKey, MapMarker[]>>,
  key: MapLayerKey,
): Partial<Record<MapLayerKey, MapMarker[]>> {
  const next = { ...prev };
  switch (key) {
    case 'businesses': delete next.businesses; return next;
    case 'gastronomy': delete next.gastronomy; return next;
    case 'services': delete next.services; return next;
    case 'classifieds': delete next.classifieds; return next;
    case 'events': delete next.events; return next;
    case 'alerts': delete next.alerts; return next;
    case 'professionals': delete next.professionals; return next;
    case 'tourist_points': delete next.tourist_points; return next;
    case 'mobility': delete next.mobility; return next;
    case 'user_location': delete next.user_location; return next;
    case 'service_areas': delete next.service_areas; return next;
    case 'boundaries': delete next.boundaries; return next;
    default: return next;
  }
}

function withLayerError(
  prev: Partial<Record<MapLayerKey, string>>,
  key: MapLayerKey,
  message: string,
): Partial<Record<MapLayerKey, string>> {
  switch (key) {
    case 'businesses': return { ...prev, businesses: message };
    case 'gastronomy': return { ...prev, gastronomy: message };
    case 'services': return { ...prev, services: message };
    case 'classifieds': return { ...prev, classifieds: message };
    case 'events': return { ...prev, events: message };
    case 'alerts': return { ...prev, alerts: message };
    case 'professionals': return { ...prev, professionals: message };
    case 'tourist_points': return { ...prev, tourist_points: message };
    case 'mobility': return { ...prev, mobility: message };
    case 'user_location': return { ...prev, user_location: message };
    case 'service_areas': return { ...prev, service_areas: message };
    case 'boundaries': return { ...prev, boundaries: message };
    default: return prev;
  }
}

function withoutLayerError(
  prev: Partial<Record<MapLayerKey, string>>,
  key: MapLayerKey,
): Partial<Record<MapLayerKey, string>> {
  const next = { ...prev };
  switch (key) {
    case 'businesses': delete next.businesses; return next;
    case 'gastronomy': delete next.gastronomy; return next;
    case 'services': delete next.services; return next;
    case 'classifieds': delete next.classifieds; return next;
    case 'events': delete next.events; return next;
    case 'alerts': delete next.alerts; return next;
    case 'professionals': delete next.professionals; return next;
    case 'tourist_points': delete next.tourist_points; return next;
    case 'mobility': delete next.mobility; return next;
    case 'user_location': delete next.user_location; return next;
    case 'service_areas': delete next.service_areas; return next;
    case 'boundaries': delete next.boundaries; return next;
    default: return next;
  }
}

/**
 * Hook para buscar entidades do mapa por bounds do viewport.
 *
 * @example
 * ```tsx
 * const { layerData, fetchByBounds } = useMapViewportFetch({
 *   fetchers: {
 *     businesses: async (bounds) => {
 *       const items = await BusinessService.getByBounds(bounds);
 *       return { markers: items.map(b => mapEntityProjection.projectBusiness(b)).filter(Boolean), truncated: false };
 *     },
 *   },
 *   debounceMs: 400,
 *   minZoom: 10,
 * });
 *
 * // Conectar ao moveend do mapa:
 * map.on('moveend', () => {
 *   const b = map.getBounds();
 *   fetchByBounds(
 *     [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
 *     map.getZoom()
 *   );
 * });
 * ```
 */
const DEFAULT_DEBOUNCE_MS = 400;
const DEFAULT_MIN_ZOOM = 10;

/**
 * Bounds só são território provado dentro do WGS84, finitos e ordenados
 * (onda 321B): NaN/Infinity, latitude 999, west>=east ou string coagida
 * nunca chegam ao fetcher como se fossem a área visível.
 */
function isProvenBounds(bounds: unknown): bounds is BoundingBox {
  if (!Array.isArray(bounds) || bounds.length !== 4) return false;
  const [west, south, east, north] = bounds as unknown[];
  const proven = (value: unknown, min: number, max: number): value is number =>
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max;
  return (
    proven(west, -180, 180) &&
    proven(east, -180, 180) &&
    proven(south, -90, 90) &&
    proven(north, -90, 90) &&
    west < east &&
    south < north
  );
}

export function useMapViewportFetch({
  fetchers,
  debounceMs: debounceMsOption = DEFAULT_DEBOUNCE_MS,
  minZoom: minZoomOption = DEFAULT_MIN_ZOOM,
  onError,
}: UseMapViewportFetchOptions): UseMapViewportFetchReturn {
  // Config inválida não desativa o portão: NaN em minZoom fazia
  // `zoom < minZoom` ser sempre falso e qualquer zoom buscava.
  const debounceMs =
    typeof debounceMsOption === 'number' &&
    Number.isFinite(debounceMsOption) &&
    debounceMsOption >= 0
      ? debounceMsOption
      : DEFAULT_DEBOUNCE_MS;
  const minZoom =
    typeof minZoomOption === 'number' && Number.isFinite(minZoomOption)
      ? minZoomOption
      : DEFAULT_MIN_ZOOM;
  const [layerData, setLayerData] = useState<Partial<Record<MapLayerKey, MapMarker[]>>>({});
  const [loadingLayers, setLoadingLayers] = useState<Set<MapLayerKey>>(new Set());
  const [errors, setErrors] = useState<Partial<Record<MapLayerKey, string>>>({});
  const [truncatedLayers, setTruncatedLayers] = useState<Set<MapLayerKey>>(new Set());
  const lastViewportRef = useRef<{ bounds: BoundingBox; zoom: number } | null>(null);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Portão anti-obsoleto por camada (onda 13): cada fetch novo invalida
  // o anterior da mesma camada. Substitui a antiga maquinaria de
  // AbortController, que era letra morta — nenhum controller era
  // registrado e o tipo LayerFetcher nem aceita `signal`, então a
  // resposta lenta dos bounds anteriores sobrescrevia a dos atuais.
  const layerGatesRef = useRef<Map<MapLayerKey, SearchRequestGate>>(new Map());
  // Camadas limpas com debounce ainda pendente: o disparo agendado não
  // pode repovoar a camada que o usuário acabou de desligar (onda 321B).
  const pendingClearedRef = useRef<Set<MapLayerKey>>(new Set());
  // Keep fetchers in a ref so callbacks don't need to re-create when fetchers object identity changes
  const fetchersRef = useRef(fetchers);
  fetchersRef.current = fetchers;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const getLayerGate = useCallback((key: MapLayerKey): SearchRequestGate => {
    let gate = layerGatesRef.current.get(key);
    if (!gate) {
      gate = createSearchRequestGate();
      layerGatesRef.current.set(key, gate);
    }
    return gate;
  }, []);

  // Fetch de uma camada específica
  const fetchLayer = useCallback(
    async (key: MapLayerKey, bounds: BoundingBox) => {
      const fetcher = getFetcherByKey(fetchersRef.current, key);
      if (!fetcher) return;

      const gate = getLayerGate(key);
      const token = gate.begin();

      setLoadingLayers((prev) => new Set([...prev, key]));
      setErrors((prev) => withoutLayerError(prev, key));

      try {
        const { markers, truncated } = await fetcher(bounds);
        // Resposta de bounds anteriores: não sobrescreve a camada.
        if (!gate.isCurrent(token)) return;
        // Payload não-array é falha do provider, nunca dado da camada.
        if (!Array.isArray(markers)) {
          throw new Error('Resposta inválida ao buscar dados do mapa');
        }
        setLayerData((prev) => withLayerMarkers(prev, key, markers));
        setTruncatedLayers((prev) => {
          const next = new Set(prev);
          if (truncated) next.add(key); else next.delete(key);
          return next;
        });
      } catch (err) {
        if (!gate.isCurrent(token)) return;
        const message = extractErrorMessage(err, 'Erro ao buscar dados');
        // Erro não mantém marcadores do território anterior como se
        // fossem dos bounds atuais (erro ≠ dado stale apresentado).
        setLayerData((prev) => withoutLayerData(prev, key));
        setErrors((prev) => withLayerError(prev, key, message));
        onErrorRef.current?.(key, err instanceof Error ? err : new Error(message));
      } finally {
        // Só a busca atual encerra o próprio loading: o finally da
        // busca velha não apaga o loading da busca nova em voo.
        if (gate.isCurrent(token)) {
          setLoadingLayers((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }
      }
    },
    [getLayerGate]
  );

  // Fetch de todas as camadas com fetcher registrado
  const fetchByBounds = useCallback(
    (bounds: BoundingBox, zoom: number) => {
      const cancelPending = () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        pendingClearedRef.current.clear();
      };

      // Zoom inválido (NaN furava a comparação) ou abaixo do mínimo e
      // bounds não provados: nenhuma busca — e o debounce agendado dos
      // bounds anteriores não dispara depois do zoom-out.
      if (
        typeof zoom !== 'number' ||
        !Number.isFinite(zoom) ||
        zoom < minZoom ||
        !isProvenBounds(bounds)
      ) {
        cancelPending();
        return;
      }

      cancelPending();
      lastViewportRef.current = { bounds, zoom };

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const cleared = pendingClearedRef.current;
        pendingClearedRef.current = new Set();
        const layerKeys = MAP_LAYER_KEYS.filter(
          (layerKey) =>
            !cleared.has(layerKey) &&
            getFetcherByKey(fetchersRef.current, layerKey) !== undefined,
        );
        layerKeys.forEach((key) => fetchLayer(key, bounds));
      }, debounceMs);
    },
    [fetchLayer, debounceMs, minZoom]
  );

  // Limpar dados de uma camada: invalida a busca em voo pra resposta
  // tardia não repovoar a camada que acabou de ser limpa, exclui a
  // camada do debounce pendente e limpa o erro stale.
  // Refetch de uma camada nos últimos bounds provados: reativar a camada
  // ou tentar de novo após erro não depende de o usuário mover o mapa.
  const refetchLayer = useCallback((key: MapLayerKey) => {
    const last = lastViewportRef.current;
    if (
      !last ||
      !Number.isFinite(last.zoom) ||
      last.zoom < minZoom ||
      !isProvenBounds(last.bounds)
    ) {
      return;
    }
    void fetchLayer(key, last.bounds);
  }, [fetchLayer, minZoom]);

  const clearLayer = useCallback((key: MapLayerKey) => {
    getLayerGate(key).invalidate();
    if (debounceTimerRef.current) {
      pendingClearedRef.current.add(key);
    }
    setLayerData((prev) => withoutLayerData(prev, key));
    setErrors((prev) => withoutLayerError(prev, key));
    setTruncatedLayers((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    setLoadingLayers((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, [getLayerGate]);

  // Cleanup no unmount: cancela o debounce e invalida todas as buscas
  // em voo (resposta tardia não aplica estado em componente desmontado).
  useEffect(() => {
    const debounceTimer = debounceTimerRef;
    const layerGates = layerGatesRef;
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      layerGates.current.forEach((gate) => gate.invalidate());
    };
  }, []);

  return { layerData, loadingLayers, errors, truncatedLayers, fetchByBounds, refetchLayer, clearLayer };
}
