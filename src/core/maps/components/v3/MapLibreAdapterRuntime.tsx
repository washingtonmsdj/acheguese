/**
 * MapLibreAdapter - Ponte entre MapLibre GL JS e o sistema de hooks v3
 *
 * Responsabilidades:
 * - Inicializar instância MapLibre no container fornecido
 * - Ouvir eventos do mapa (moveend, zoomend, click) e traduzir para o domínio
 * - Conectar com useViewportBridge para sincronização bidirecional
 * - Disparar fetchByBounds no moveend
 * - Expor ref da instância para casos avançados
 *
 * NÃO conhece providers. NÃO contém lógica de negócio.
 * É a única camada que importa maplibre-gl diretamente.
 *
 * @module core/maps/components/v3
 */
import { logger } from '@/shared/utils/logger';
import React, { useEffect, useRef, useImperativeHandle, forwardRef, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { CATEGORY_CONFIGS } from '@/core/business/config/categoryFilters';
import * as maplibregl from "maplibre-gl";
import { useViewportBridge } from './useViewportBridge';
import { getMarkerConfig } from '../../config/markerConfig';
import { useRobustGeolocation } from '@/shared/hooks/useRobustGeolocation';
import { useMapClustering } from '../../hooks/useMapClustering';
import { MapSearchControl } from './controls/MapSearchControl';
import { matchesMapEntitySearch } from '../../utils/mapMarkerSearch';
import { MapLocationControl } from './controls/MapLocationControl';
import { MapLayerControl } from './controls/MapLayerControl';
import { MapTerritoryControl } from './controls/MapTerritoryControl';
import { MapControlsLayout } from './controls/MapControlsLayout';
import { MapRadiusControl } from './controls/MapRadiusControl';
import { createUserLocationSvg } from '@/shared/utils/safeSvg';
import type { BoundingBox, MapViewport, MapMarker } from '../../types/core';
import type { TerritoryPolygon } from '../../hooks/useTerritoryPolygon';
import type { MapControlsConfig, UserLocationMarkerConfig } from './controls/types';
import type { ResolvedTerritory } from '@/core/routing/hooks/useResolveTerritoryFromUrl';

// Icone de categoria do marcador como no SVG. Antes isso usava
// renderToStaticMarkup de react-dom/server, que arrastava o renderer de
// servidor (~70 KB) para o bundle do cliente so para desenhar um icone.
// Render client sincrono num container destacado produz o mesmo SVG com o
// react-dom que ja esta na pagina; cache por slug evita re-render por marcador.
const categoryIconSvgCache = new Map<string, SVGSVGElement>();

function categoryIconSvg(
  slug: string,
  Icon: React.ComponentType<Record<string, unknown>>,
): SVGSVGElement | null {
  const cached = categoryIconSvgCache.get(slug);
  if (cached) return cached.cloneNode(true) as SVGSVGElement;
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => {
      root.render(
        React.createElement(Icon, {
          size: 18,
          color: 'currentColor',
          'aria-hidden': true,
        }),
      );
    });
    const svg = host.querySelector('svg');
    if (!svg) return null;
    categoryIconSvgCache.set(slug, svg);
    return svg.cloneNode(true) as SVGSVGElement;
  } finally {
    root.unmount();
  }
}

function resolveCssHslToken(variable: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return value ? `hsl(${value})` : fallback;
}
import {
  createClusterRenderMarker,
  createUserLocationMarker,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  getRecordBoolean,
  MARKER_TYPE_TO_LAYER,
  readMapState,
  type RenderMarker,
  setRecordBoolean,
  writeMapState,
  type CircleArea,
} from './MapLibreAdapter.helpers';
export interface MapLibreAdapterHandle {
  /** Acesso direto à instância MapLibre (para casos avançados) */
  getMap: () => maplibregl.Map | null;
  /** Voar para coordenadas */
  flyTo: (viewport: Partial<MapViewport>) => void;
  /** ID único do mapa para componentes filhos */
  getMapId: () => string;
}

export interface MapClusterRenderOptions {
  radius?: number;
  maxZoom?: number;
  minPoints?: number;
}

export type MapMarkerPresentation = 'default' | 'compact';

export interface MapLibreAdapterProps {
  /** URL do estilo de tiles */
  styleUrl: string;
  /** Viewport inicial */
  initialViewport?: Partial<MapViewport>;
  /** Polígonos de território a renderizar sobre o mapa */
  territoryPolygons?: TerritoryPolygon[];
  /**
   * Marcadores de ponto de interesse.
   * Usa o tipo canônico MapMarker de types/core.
   */
  markers?: MapMarker[];
  /** Callback quando marcador é clicado */
  onMarkerClick?: (id: string) => void;
  /** Área circular (ex: raio de CEP) */
  circle?: CircleArea;
  /** Callback quando viewport muda (moveend/zoomend) */
  onViewportChange?: (viewport: MapViewport, bounds: BoundingBox, userInitiated?: boolean) => void;
  /** Callback quando usuário clica no mapa */
  onMapClick?: (coords: { latitude: number; longitude: number }) => void;
  /** Callback quando mapa termina de carregar */
  onLoad?: () => void;
  /** Configuração de controles do mapa (busca, localização, camadas, etc) */
  controls?: MapControlsConfig;
  /** Configuração do marcador de localização do usuário */
  userLocationMarker?: UserLocationMarkerConfig;
  /** Território resolvido (para controle territorial) */
  resolved?: ResolvedTerritory | null;
  fitTerritoryBounds?: boolean;
  autoCenterTerritory?: boolean;
  territoryFitPadding?: number | maplibregl.PaddingOptions;
  territoryFitMaxZoom?: number;
  /** Habilitar clustering de marcadores */
  enableClustering?: boolean;
  clusterOptions?: MapClusterRenderOptions;
  markerPresentation?: MapMarkerPresentation;
  /** Configuração de raio de busca */
  radiusControl?: {
    enabled: boolean;
    initialRadius?: number;
    minRadius?: number;
    maxRadius?: number;
    onRadiusPreview?: (radiusKm: number) => void;
    onRadiusChange?: (radiusKm: number) => void;
    onDisable?: () => void;
    isActive?: boolean;
    counts?: {
      businesses?: number;
      events?: number;
      alerts?: number;
      touristPoints?: number;
    };
  };
  /** Exibir attribution do mapa. Padrão: true */
  attribution?: boolean;
  /** Crédito adicional. Use false quando o estilo já declara a atribuição completa. */
  customAttribution?: string | false;
  /** Ocultar controles de navegação. Padrão: false */
  hideNavigationControl?: boolean;
  /** Canto dos controles de zoom quando visíveis. */
  navigationControlPosition?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  /** Permitir interação direta no mapa (arrasto, zoom, teclado). Padrão: true */
  interactive?: boolean;
  className?: string;
}

function hasFiniteMapCoordinates(latitude: unknown, longitude: unknown): latitude is number {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function toFiniteMapCoordinates(latitude: unknown, longitude: unknown): [number, number] | null {
  const lat = typeof latitude === 'number' || typeof latitude === 'string' ? Number(latitude) : NaN;
  const lng = typeof longitude === 'number' || typeof longitude === 'string' ? Number(longitude) : NaN;
  return hasFiniteMapCoordinates(lat, lng) ? [lat, lng] : null;
}


/**
 * Adaptador MapLibre GL JS para o sistema de hooks v3.
 *
 * @example
 * ```tsx
 * const adapterRef = useRef<MapLibreAdapterHandle>(null);
 *
 * <MapLibreAdapter
 *   ref={adapterRef}
 *   styleUrl="https://tiles.openfreemap.org/styles/positron"
 *   onViewportChange={(viewport, bounds) => {
 *     fetchByBounds(bounds, viewport.zoom);
 *   }}
 * />
 * ```
 */
// ─── Refs de marcadores com mapa por ID para diffing ─────────────────────────
export const MapLibreAdapter = forwardRef<MapLibreAdapterHandle, MapLibreAdapterProps>(
  function MapLibreAdapter(
    { 
      styleUrl, 
      initialViewport, 
      territoryPolygons = [], 
      markers = [], 
      onMarkerClick, 
      circle, 
      onViewportChange, 
      onMapClick, 
      onLoad, 
      controls,
      userLocationMarker,
      resolved,
      fitTerritoryBounds = false,
      autoCenterTerritory = true,
      territoryFitPadding,
      territoryFitMaxZoom,
      enableClustering = false,
      clusterOptions,
      markerPresentation = 'default',
      radiusControl,
      attribution = true,
      customAttribution = '© <a href="https://openstreetmap.org">OpenStreetMap</a>',
      hideNavigationControl = false,
      navigationControlPosition = 'bottom-right',
      interactive = true,
      className 
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    // Map<markerId, Marker> para diffing eficiente
    const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
    const markerSignaturesRef = useRef<Map<string, string>>(new Map());
    const viewportCallbackRef = useRef(onViewportChange);
    viewportCallbackRef.current = onViewportChange;
    const markerCallbackRef = useRef(onMarkerClick);
    markerCallbackRef.current = onMarkerClick;
    const { handleMapMove } = useViewportBridge();

    // Estado do viewport para clustering
    const [currentBounds, setCurrentBounds] = React.useState<BoundingBox | null>(null);
    const [currentZoom, setCurrentZoom] = React.useState<number>(DEFAULT_ZOOM);
    
    // ID único do mapa para componentes filhos
    const reactMapId = React.useId();
    const mapId = React.useMemo(() => `map-${reactMapId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [reactMapId]);
    const markerSizing = React.useMemo(() => {
      if (markerPresentation === 'compact') {
        return {
          marker: 28,
          markerFont: 10,
          markerBorder: 1.5,
          clusterSmall: 30,
          clusterMedium: 34,
          clusterLarge: 38,
          clusterFont: 11,
          clusterBorder: 2,
        };
      }

      return {
        marker: 36,
        markerFont: 12,
        markerBorder: 2,
        clusterSmall: 40,
        clusterMedium: 50,
        clusterLarge: 60,
        clusterFont: 14,
        clusterBorder: 3,
      };
    }, [markerPresentation]);
    const clusterRadius = clusterOptions?.radius ?? 60;
    const clusterMaxZoom = clusterOptions?.maxZoom ?? 16;
    const clusterMinPoints = clusterOptions?.minPoints ?? 2;

    // Expor handle imperativo
    useImperativeHandle(ref, () => ({
      getMap: () => mapRef.current,
      flyTo: (viewport) => {
        const map = mapRef.current;
        if (!map) return;
        const requestedCenter = viewport.center;
        if (requestedCenter && !hasFiniteMapCoordinates(requestedCenter.latitude, requestedCenter.longitude)) return;
        map.flyTo({
          center: requestedCenter
            ? [requestedCenter.longitude, requestedCenter.latitude]
            : undefined,
          zoom: Number.isFinite(viewport.zoom) ? viewport.zoom : undefined,
          duration: 800,
        });
      },
      getMapId: () => mapId,
    }));

    // Extrair bounds do mapa como BoundingBox
    const extractBounds = useCallback((map: maplibregl.Map): BoundingBox => {
      const b = map.getBounds();
      return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    }, []);

    // Inicializar mapa
    useEffect(() => {
      if (!containerRef.current || mapRef.current) return;

      const initialCenter = initialViewport?.center;
      const center: [number, number] = initialCenter && hasFiniteMapCoordinates(initialCenter.latitude, initialCenter.longitude)
        ? [initialCenter.longitude, initialCenter.latitude]
        : DEFAULT_CENTER;

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: styleUrl,
        center,
        zoom: initialViewport?.zoom ?? DEFAULT_ZOOM,
        bearing: initialViewport?.bearing ?? 0,
        pitch: initialViewport?.pitch ?? 0,
        attributionControl: false,
        interactive,
      });

      if (attribution) {
        map.addControl(
          new maplibregl.AttributionControl({
            compact: true,
            customAttribution: customAttribution || undefined,
          }),
          'bottom-left'
        );
      }

      if (!hideNavigationControl) {
        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          navigationControlPosition
        );
      }

      // Evento: mapa carregado
      map.on('load', () => {
        setCurrentBounds(extractBounds(map));
        setCurrentZoom(map.getZoom());
        onLoad?.();
      });

      // MapLibre v6 exige resolver dedicado para imagens ausentes. O evento
      // styleimagemissing permanece apenas para observacao de imagens que o
      // resolver nao conseguiu fornecer.
      map.setMissingStyleImageResolver((id: string) => {
        if (!map.hasImage(id)) {
          map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
        }
      });

      // Evento: idle — mapa estabilizou, tiles carregados
      // Expor estado real via window.__mapState para testes E2E
      map.on('idle', () => {
        onLoad?.(); // compatibilidade
        if (typeof window !== 'undefined') {
          const s = readMapState();
          s.loaded = map.loaded();
          s.tilesLoaded = map.areTilesLoaded();
          s.idle = true;
          s.zoom = map.getZoom();
          const c = map.getCenter();
          s.lastCenter = { lat: c.lat, lng: c.lng };
          writeMapState(s);
        }
      });

      // Evento: erro do mapa
      map.on('error', (e: { error?: { message?: string }; preventDefault?: () => void }) => {
        // Suprimir avisos de dados de tiles com valores null (comum em tiles OSM)
        const errorMessage = e.error?.message || '';
        if (errorMessage.includes('Expected value to be of type number, but found null')) {
          // Aviso conhecido: tiles do OSM podem ter propriedades null
          // Não afeta renderização do mapa, apenas log silencioso
          e.preventDefault?.();
          return;
        }

        // Outros erros são registrados para debug
        logger.warn('[MapLibreAdapter] Map error:', errorMessage);

        if (typeof window !== 'undefined') {
          const s = readMapState();
          (s.errors = s.errors || []).push(errorMessage || 'unknown');
          writeMapState(s);
        }
      });

      // Evento: perda de contexto WebGL — via map.on, não listener manual no canvas
      map.on('webglcontextlost', () => {
        if (typeof window !== 'undefined') {
          const s = readMapState();
          s.webglContextLost = true;
          writeMapState(s);
        }
      });

      // Evento: fim de movimento (pan + zoom)
      let userMovement = false;
      map.on('movestart', (event) => { userMovement = Boolean(event.originalEvent); });
      map.on('move', (event) => { if (event.originalEvent) userMovement = true; });
      map.on('moveend', () => {
        const center = map.getCenter();
        const zoom = map.getZoom();
        const bounds = extractBounds(map);

        const viewport: MapViewport = {
          center: { latitude: center.lat, longitude: center.lng },
          zoom,
          bearing: map.getBearing(),
          pitch: map.getPitch(),
          bounds,
        };

        // Atualizar estado para clustering
        setCurrentBounds(bounds);
        setCurrentZoom(zoom);

        // Sincronizar com useViewportBridge (atualiza estado interno)
        handleMapMove(viewport);

        // Notificar consumidor externo (para viewport fetch)
        viewportCallbackRef.current?.(viewport, bounds, userMovement);
        userMovement = false;

        // Atualizar __mapState para testes de pan/zoom
        if (typeof window !== 'undefined') {
          const s = readMapState();
          s.zoom = zoom;
          s.lastCenter = { lat: center.lat, lng: center.lng };
          writeMapState(s);
        }
      });

      map.on('zoomend', () => {
        setCurrentBounds(extractBounds(map));
        setCurrentZoom(map.getZoom());
      });

      // Evento: clique no mapa
      map.on('click', (e) => {
        onMapClick?.({
          latitude: e.lngLat.lat,
          longitude: e.lngLat.lng,
        });
      });

      mapRef.current = map;

      const markerRegistry = markersRef.current;
      const markerSignatures = markerSignaturesRef.current;

      return () => {
        map.remove();
        mapRef.current = null;
        markerRegistry.clear();
        markerSignatures.clear();
      };
    // Inicialização única — dependências intencionalmente omitidas
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sincronizar estilo quando mudar — usa ref para evitar setStyle desnecessário
    const currentStyleUrlRef = useRef(styleUrl);
    useEffect(() => {
      const map = mapRef.current;
      if (!map || currentStyleUrlRef.current === styleUrl) return;
      currentStyleUrlRef.current = styleUrl;
      map.setStyle(styleUrl);
    }, [styleUrl]);

    // ── Câmera dinâmica (para NeighborhoodMap que atualiza centro ao localizar) ──
    // Só aplica quando initialViewport muda após a montagem (não na inicialização).
    const isFirstRender = useRef(true);
    useEffect(() => {
      if (isFirstRender.current) { isFirstRender.current = false; return; }
      const map = mapRef.current;
      if (!map || !initialViewport?.center) return;
      if (!hasFiniteMapCoordinates(initialViewport.center.latitude, initialViewport.center.longitude)) return;
      map.flyTo({
        center: [initialViewport.center.longitude, initialViewport.center.latitude],
        zoom: Number.isFinite(initialViewport.zoom) ? initialViewport.zoom : map.getZoom(),
        duration: 1000,
        essential: true,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialViewport?.center?.latitude, initialViewport?.center?.longitude, initialViewport?.zoom]);

    // ── Centralizar no território quando polígonos chegarem ───────────────────
    // Comportamento SSOT: qualquer consumidor do MapLibreAdapter (MapaPageV4,
    // EmpresasLandingPage, NeighborhoodMap) centraliza automaticamente no
    // território quando os polígonos do Nominatim chegam — sem precisar
    // implementar essa lógica em cada página.
    const centeredOnTerritory = useRef(false);
    useEffect(() => {
      // Resetar flag quando o território muda
      centeredOnTerritory.current = false;
    }, [resolved]);

    useEffect(() => {
      if (!autoCenterTerritory || centeredOnTerritory.current || territoryPolygons.length === 0) return;
      const map = mapRef.current;
      if (!map) return;
      centeredOnTerritory.current = true;

      const fly = () => {
        if (fitTerritoryBounds) {
          const bounds = new maplibregl.LngLatBounds();
          let points = 0;

          territoryPolygons.forEach((poly) => {
            poly.coordinates.forEach(([lat, lng]) => {
              const normalized = toFiniteMapCoordinates(lat, lng);
              if (!normalized) return;

              const [safeLat, safeLng] = normalized;
              bounds.extend([safeLng, safeLat]);
              points += 1;
            });
          });

          if (points >= 2) {
            const west = bounds.getWest();
            const east = bounds.getEast();
            const south = bounds.getSouth();
            const north = bounds.getNorth();
            const isValidBox =
              [west, east, south, north].every(Number.isFinite) &&
              Math.abs(east - west) > 0.000001 &&
              Math.abs(north - south) > 0.000001;

            if (isValidBox) {
              try {
                map.fitBounds(bounds, {
                  padding: territoryFitPadding ?? 32,
                  maxZoom: territoryFitMaxZoom,
                  duration: 800,
                });
                return;
              } catch (error) {
                logger.debug('[MapLibreAdapter] Ignorando fitBounds territorial invalido:', error);
              }
            }
          }
        }

        if (territoryPolygons.length === 1) {
          const [lat, lng] = territoryPolygons[0].center;
          if (!hasFiniteMapCoordinates(lat, lng)) return;
          const isCity =
            resolved?.kind === 'location' &&
            resolved.location.geographic_path.split('/').filter(Boolean).length === 3;
          map.flyTo({ center: [lng, lat], zoom: territoryFitMaxZoom ?? (isCity ? 12 : 14), duration: 800 });
        } else {
          const validCenters = territoryPolygons
            .map((polygon) => polygon.center)
            .filter(([lat, lng]) => hasFiniteMapCoordinates(lat, lng));
          if (validCenters.length === 0) return;
          const n = validCenters.length;
          const lat = validCenters.reduce((s, p) => s + p[0], 0) / n;
          const lng = validCenters.reduce((s, p) => s + p[1], 0) / n;
          map.flyTo({ center: [lng, lat], zoom: 13, duration: 800 });
        }
      };

      if (map.isStyleLoaded()) fly();
      else map.once('load', fly);
    }, [territoryPolygons, resolved, autoCenterTerritory, fitTerritoryBounds, territoryFitPadding, territoryFitMaxZoom]);

    // ── Camada de território (polígonos de bairro/cidade) ──────────────────────
    // Renderiza os polígonos do território ativo sobre o mapa base.
    // IDs de source/layer prefixados para não colidir com layers do estilo.
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      const TERRITORY_SOURCE_PREFIX = 'territory-source-';
      const TERRITORY_FILL_PREFIX   = 'territory-fill-';
      const TERRITORY_LINE_PREFIX   = 'territory-line-';

      const apply = () => {
        if (!map.isStyleLoaded()) return false;

        // Remover layers/sources anteriores
        const style = map.getStyle();
        let appliedPolygons = 0;
        let appliedCoordinates = 0;
        let west = Infinity;
        let south = Infinity;
        let east = -Infinity;
        let north = -Infinity;
        if (style?.sources) {
          Object.keys(style.sources)
            .filter((id) => id.startsWith(TERRITORY_SOURCE_PREFIX))
            .forEach((sourceId) => {
              const idx = sourceId.replace(TERRITORY_SOURCE_PREFIX, '');
              const fillId = `${TERRITORY_FILL_PREFIX}${idx}`;
              const lineId = `${TERRITORY_LINE_PREFIX}${idx}`;
              if (map.getLayer(fillId)) map.removeLayer(fillId);
              if (map.getLayer(lineId)) map.removeLayer(lineId);
              if (map.getSource(sourceId)) map.removeSource(sourceId);
            });
        }

        territoryPolygons.forEach((poly, i) => {
          const sourceId = `${TERRITORY_SOURCE_PREFIX}${i}`;
          const fillId   = `${TERRITORY_FILL_PREFIX}${i}`;
          const lineId   = `${TERRITORY_LINE_PREFIX}${i}`;

          // Projeto usa [lat, lng]; GeoJSON exige [lng, lat]
          // Validar coordenadas antes de converter
          const ring = poly.coordinates
            .map(([lat, lng]) => toFiniteMapCoordinates(lat, lng))
            .filter((coords): coords is [number, number] => Boolean(coords))
            .map(([lat, lng]) => [lng, lat] as [number, number]);
          
          // Verificar se temos coordenadas válidas suficientes
          if (ring.length < 3) {
            logger.warn(`[MapLibreAdapter] Polígono ${poly.name} tem coordenadas insuficientes ou inválidas`);
            return;
          }
          
          // Fechar anel se necessário
          if (
            ring.length > 0 &&
            (ring[0][0] !== ring[ring.length - 1][0] ||
              ring[0][1] !== ring[ring.length - 1][1])
          ) {
            ring.push(ring[0]);
          }

          map.addSource(sourceId, {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: { type: 'Polygon', coordinates: [ring] },
              properties: { name: poly.name },
            },
          });
          map.addLayer({
            id: fillId,
            type: 'fill',
            source: sourceId,
            paint: { 'fill-color': poly.color, 'fill-opacity': poly.fillOpacity ?? 0.18 },
          });

          map.addLayer({
            id: lineId,
            type: 'line',
            source: sourceId,
            paint: {
              'line-color': poly.color,
              'line-width': poly.lineWidth ?? 3,
              'line-opacity': poly.lineOpacity ?? 1,
            },
          });
          appliedPolygons += 1;
          appliedCoordinates += ring.length;
          ring.forEach(([lng, lat]) => {
            west = Math.min(west, lng);
            south = Math.min(south, lat);
            east = Math.max(east, lng);
            north = Math.max(north, lat);
          });
        });

        if (typeof window !== 'undefined') {
          const state = readMapState();
          state.territoryPolygonCount = appliedPolygons;
          state.territoryCoordinateCount = appliedCoordinates;
          state.territoryBounds =
            appliedCoordinates > 0 && [west, south, east, north].every(Number.isFinite)
              ? { west, south, east, north }
              : undefined;
          writeMapState(state);
        }

        return true;
      };

      let disposed = false;
      const applyWhenReady = () => {
        if (disposed) return;
        apply();
      };
      const retryTimer = window.setTimeout(applyWhenReady, 250);

      if (map.isStyleLoaded()) {
        applyWhenReady();
      } else {
        map.once('load', applyWhenReady);
        map.once('idle', applyWhenReady);
      }

      return () => {
        disposed = true;
        window.clearTimeout(retryTimer);
        map.off('load', applyWhenReady);
        map.off('idle', applyWhenReady);
      };
    }, [territoryPolygons]);

    // ── Círculo (área de CEP) ──────────────────────────────────────────────────
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      const CIRCLE_SOURCE = 'adapter-circle-source';
      const CIRCLE_FILL   = 'adapter-circle-fill';
      const CIRCLE_LINE   = 'adapter-circle-line';

      const apply = () => {
        if (map.getLayer(CIRCLE_FILL)) map.removeLayer(CIRCLE_FILL);
        if (map.getLayer(CIRCLE_LINE)) map.removeLayer(CIRCLE_LINE);
        if (map.getSource(CIRCLE_SOURCE)) map.removeSource(CIRCLE_SOURCE);

        if (!circle) return;

        const [lat, lng] = circle.center;
        const r = circle.radiusMeters;
        const steps = 64;
        const coords: [number, number][] = Array.from({ length: steps }, (_, i) => {
          const angle = (i / steps) * 2 * Math.PI;
          const dLat = (r / 111320) * Math.cos(angle);
          const dLng = (r / (111320 * Math.cos((lat * Math.PI) / 180))) * Math.sin(angle);
          return [lng + dLng, lat + dLat];
        });
        coords.push(coords[0]);

        const brandColor = resolveCssHslToken(
          '--territory-brand',
          getMarkerConfig('business').color,
        );

        map.addSource(CIRCLE_SOURCE, {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: {} },
        });
        map.addLayer({ id: CIRCLE_FILL, type: 'fill', source: CIRCLE_SOURCE, paint: { 'fill-color': brandColor, 'fill-opacity': 0.1 } });
        map.addLayer({ id: CIRCLE_LINE, type: 'line', source: CIRCLE_SOURCE, paint: { 'line-color': brandColor, 'line-width': 2 } });
        map.flyTo({ center: [lng, lat], zoom: 14 });
      };

      if (map.isStyleLoaded()) apply();
      else map.once('load', apply);
    }, [circle]);

    // ── Controles integrados ──────────────────────────────────────────────────
    // Geolocalização lazy — só inicia quando o usuário clica no botão de localização
    const {
      coords: userLocation,
      loading: loadingLocation,
      error: locationError,
      permissionState: locationPermission,
      requestLocation: handleRequestLocation,
      isHighAccuracy,
    } = useRobustGeolocation({
      useCache: true, // usa cache se disponível, sem solicitar GPS automaticamente
      onSuccess: (coords) => {
        if (controls?.location?.autoFlyTo !== false) {
          const zoom = controls?.location?.flyToZoom ?? (coords.accuracy < 100 ? 16 : 14);
          mapRef.current?.flyTo({
            center: [coords.longitude, coords.latitude],
            zoom,
            duration: 800,
          });
        }
      },
    });

    // Solicitar localização automaticamente ao montar (para marcador aparecer)
    React.useEffect(() => {
      if (userLocationMarker?.enabled && userLocationMarker?.autoAdd) {
        logger.debug('[MapLibreAdapter] Solicitando localização para marcador automático...');
        handleRequestLocation();
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // Apenas uma vez ao montar

    const [searchQuery, setSearchQuery] = React.useState('');
    const locationAccuracy = userLocation?.accuracy;

    // ── Estado de camadas visíveis — suporta modo controlado e não-controlado ──
    const [internalVisibleLayers, setInternalVisibleLayers] = React.useState<Record<string, boolean>>(
      () => Object.fromEntries((controls?.layers?.layers ?? []).map((k) => [k, true])),
    );
    const controlledVisibleLayers = controls?.layers?.visibleLayers;
    const isLayerVisibilityControlled = controlledVisibleLayers !== undefined;
    const visibleLayers = isLayerVisibilityControlled
      ? controlledVisibleLayers
      : internalVisibleLayers;

    // Re-sincroniza estado interno quando a lista de camadas muda
    React.useEffect(() => {
      if (!controls?.layers?.layers) return;
      if (isLayerVisibilityControlled) return;
      setInternalVisibleLayers((prev) => {
        let next: Record<string, boolean> = {};
        controls.layers?.layers.forEach((key) => {
          next = setRecordBoolean(next, key, getRecordBoolean(prev, key) ?? true);
        });
        return next;
      });
    }, [controls?.layers?.layers, isLayerVisibilityControlled]);

    const handleLayerToggle = React.useCallback((key: string, visible: boolean) => {
      if (!isLayerVisibilityControlled) {
        setInternalVisibleLayers((prev) => setRecordBoolean(prev, key, visible));
      }
      controls?.layers?.onLayerToggle?.(key, visible);
    }, [controls?.layers, isLayerVisibilityControlled]);

    // Mapeamento tipo de marcador → chave de camada
    // Filtrar marcadores por busca
    const filteredMarkers = React.useMemo(() => {
      let result = markers;

      // Filtro de busca
      if (searchQuery.trim() && controls?.search) {
        result = result.filter((m) => matchesMapEntitySearch(m, searchQuery));
      }

      // Filtro de camadas — só aplica se houver controle de camadas configurado
      if (controls?.layers?.enabled) {
        result = result.filter((m) => {
          const metadataLayerKey =
            typeof m.metadata?.map_layer_key === 'string' ? m.metadata.map_layer_key : undefined;
          const layerKey = metadataLayerKey ?? MARKER_TYPE_TO_LAYER[m.type];
          if (!layerKey) return true; // tipo sem camada → sempre visível
          return getRecordBoolean(visibleLayers, layerKey) !== false;
        });
      }

      return result;
    }, [markers, searchQuery, controls?.search, controls?.layers?.enabled, visibleLayers]);

    // Adicionar marcador de localização do usuário se configurado
    const allMarkers = React.useMemo(() => {
      const result = [...filteredMarkers];
      if (userLocationMarker?.enabled && userLocation) {
        const userMarker = createUserLocationMarker(
          {
            latitude: userLocation.latitude,
            longitude: userLocation.longitude,
          },
          userLocationMarker.label,
        );
        if (userMarker) result.push(userMarker);
      }
      return result;
    }, [filteredMarkers, userLocationMarker, userLocation]);

    // ── Clustering de marcadores ─────────────────────────────────────────────
    const { clusters, isReady: clusteringReady } = useMapClustering({
      markers: filteredMarkers,
      bounds: currentBounds,
      zoom: currentZoom,
      enabled: enableClustering,
      radius: clusterRadius,
      maxZoom: clusterMaxZoom,
      minPoints: clusterMinPoints,
    });

    // Usar clusters se clustering estiver habilitado, senão usar marcadores diretos
    const markersToRender = React.useMemo<RenderMarker[]>(() => {
      const shouldRenderIndividualMarkers = currentZoom >= clusterMaxZoom + 1;

      if (!enableClustering || shouldRenderIndividualMarkers || !clusteringReady) {
        return allMarkers;
      }

      // Converter clusters para marcadores
      const clusteredMarkers = clusters.flatMap((cluster) => {
        if (cluster.properties.cluster) {
          const [longitude, latitude] = cluster.geometry.coordinates;
          const normalized = toFiniteMapCoordinates(latitude, longitude);
          if (!normalized) return [];
          const [safeLat, safeLng] = normalized;

          // É um cluster (contagem não provada não vira marcador "0 itens")
          const clusterMarker = createClusterRenderMarker(
            cluster.id,
            cluster.properties.point_count ?? 0,
            [safeLng, safeLat],
          );
          return clusterMarker ? [clusterMarker] : [];
        }

        return cluster.properties.marker ? [cluster.properties.marker] : [];
      });
      return [...clusteredMarkers, ...allMarkers.filter((marker) => marker.metadata?.isUserLocation === true)];
    }, [enableClustering, clusteringReady, clusters, allMarkers, currentZoom, clusterMaxZoom]);

    // ── Marcadores com diffing por ID ─────────────────────────────────────────
    // Só remove/adiciona marcadores que mudaram — evita recriar todos a cada pan/zoom.
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      const syncMarkers = () => {
        const current = markersRef.current;
        const markerSignatures = markerSignaturesRef.current;
        const nextIds = new Set(markersToRender.map((m) => m.id));

        // Remover marcadores que não existem mais
        current.forEach((marker, id) => {
          if (!nextIds.has(id)) {
            marker.remove();
            current.delete(id);
            markerSignatures.delete(id);
          }
        });

        // Adicionar marcadores novos
        markersToRender.forEach((marker) => {
          // ✅ SSOT: Validar coordenadas antes de desestruturar
          if (!marker.coordinates) return;
          
          const { latitude: lat, longitude: lng } = marker.coordinates;
          const normalized = toFiniteMapCoordinates(lat, lng);
          if (!normalized) return;
          const [safeLat, safeLng] = normalized;

          const metadata = (marker.metadata ?? {}) as Record<string, unknown>;
          const markerSubtitle = "subtitle" in marker ? marker.subtitle : undefined;
          const isUserLocation = metadata.isUserLocation === true;
          const isTerritoryReference = metadata.isTerritoryReference === true;
          const isCluster = metadata.isCluster === true;
          const pointCount = typeof metadata.pointCount === 'number' ? metadata.pointCount : 0;
          const markerSignature = [
            marker.type,
            safeLat.toFixed(6),
            safeLng.toFixed(6),
            isUserLocation ? 'user' : 'poi',
            isTerritoryReference ? `${marker.title}|${markerSubtitle ?? ''}` : '',
            isCluster ? pointCount : '',
            markerPresentation,
            String(metadata.category ?? ''),
            metadata.selected === true ? 'selected' : '',
          ].join('|');
          const currentMarker = current.get(marker.id);

          if (currentMarker && markerSignatures.get(marker.id) === markerSignature) {
            currentMarker.setLngLat([safeLng, safeLat]);
            return;
          }

          if (currentMarker) {
            currentMarker.remove();
            current.delete(marker.id);
            markerSignatures.delete(marker.id);
          }

          const el = document.createElement('div');

          if (isTerritoryReference) {
            el.style.cssText = 'position:relative;display:block;width:22px;height:22px;pointer-events:none;';
            const point = document.createElement('span');
            point.style.cssText = 'position:absolute;inset:0;display:block;box-sizing:border-box;width:22px;height:22px;border:5px solid hsl(var(--territory-on-image));border-radius:50%;background:hsl(var(--territory-brand));box-shadow:0 2px 8px hsl(var(--territory-image-overlay)/.3);';
            const label = document.createElement('span');
            label.style.cssText = 'position:absolute;left:50%;bottom:calc(100% + 8px);display:flex;width:max-content;max-width:min(185px,calc(100vw - 2rem));transform:translateX(-50%);flex-direction:column;gap:1px;border:1px solid hsl(var(--territory-border)/.75);border-radius:8px;background:hsl(var(--territory-surface)/.96);padding:5px 8px;box-shadow:0 2px 8px hsl(var(--territory-image-overlay)/.16);font:600 11px/1.2 var(--font-sans);color:hsl(var(--territory-ink));white-space:normal;';
            const title = document.createElement('span');
            title.textContent = marker.title;
            const subtitle = document.createElement('small');
            subtitle.textContent = markerSubtitle ?? 'Referência territorial';
            subtitle.style.cssText = 'font:500 9px/1.2 var(--font-sans);color:hsl(var(--territory-muted-strong));';
            label.append(title, subtitle);
            el.append(point, label);
          } else if (isUserLocation) {
            el.style.cssText = 'width:60px;height:60px;display:flex;align-items:center;justify-content:center;position:relative;pointer-events:auto;';
            // ✅ SEGURO - Usa DOM API ao invés de innerHTML
            const svg = createUserLocationSvg(
              resolveCssHslToken('--territory-brand', getMarkerConfig('user_location').color),
            );
            el.appendChild(svg);
          } else if (isCluster) {
            // Renderizar cluster
            const size = pointCount < 10
              ? markerSizing.clusterSmall
              : pointCount < 50
                ? markerSizing.clusterMedium
                : markerSizing.clusterLarge;
            el.style.cssText = [
              `width:${size}px`, `height:${size}px`,
              'display:flex', 'align-items:center', 'justify-content:center',
              'border-radius:50%',
              'background:hsl(var(--territory-brand))',
              `border:${markerSizing.clusterBorder}px solid hsl(var(--territory-on-image))`,
              'box-shadow:0 2px 12px hsl(var(--territory-image-overlay)/.4)',
              'cursor:pointer',
              'font-weight:bold',
              'color:hsl(var(--territory-on-image))',
              `font-size:${markerSizing.clusterFont}px`,
            ].join(';');
            el.textContent = String(pointCount);

            // Ao clicar no cluster, dar zoom
            el.addEventListener('click', () => {
              const targetZoom = map.getZoom() + 2;
              setCurrentZoom(targetZoom);
              map.flyTo({
                center: [safeLng, safeLat],
                zoom: targetZoom,
                duration: 500,
              });
              window.setTimeout(() => {
                setCurrentBounds(extractBounds(map));
                setCurrentZoom(map.getZoom());
              }, 650);
            });
          } else {
            // Usa SSOT: getMarkerConfig de markerConfig.ts
            const markerType = marker.type === 'cluster' ? 'business' : marker.type;
            const cfg = getMarkerConfig(markerType);
            el.style.cssText = [
              `width:${markerSizing.marker}px`, `height:${markerSizing.marker}px`,
              'display:flex', 'align-items:center', 'justify-content:center',
              'border-radius:50% 50% 50% 0', 'transform:rotate(-45deg)',
              `background:${cfg.color}`,
              `border:${markerSizing.markerBorder}px solid hsl(var(--territory-on-image))`,
              'box-shadow:0 2px 8px hsl(var(--territory-image-overlay)/.35)',
              'cursor:pointer',
            ].join(';');
            const inner = document.createElement('span');
            inner.style.cssText = `transform:rotate(45deg);font-size:${markerSizing.markerFont}px;line-height:1;font-weight:800;color:hsl(var(--territory-on-image));font-family:var(--font-sans);`;
            inner.textContent = cfg.abbr;
            const category = typeof metadata.category === 'string'
              ? Object.values(CATEGORY_CONFIGS).find((config) => config.slug === metadata.category)
              : undefined;
            if (category) {
              el.style.background = 'hsl(var(--territory-brand))';
              inner.style.transform = 'none';
              inner.textContent = '';
              const svg = categoryIconSvg(
                category.slug,
                category.icon as React.ComponentType<Record<string, unknown>>,
              );
              if (svg) inner.appendChild(svg);
            }
            if (metadata.selected === true) el.style.boxShadow = '0 0 0 4px hsl(var(--territory-sun)),0 3px 12px hsl(var(--territory-image-overlay)/.4)';
            el.appendChild(inner);
          }

          if (onMarkerClick && !isUserLocation && !isCluster) {
            el.addEventListener('click', () => markerCallbackRef.current?.(marker.id));
          }

          const m = new maplibregl.Marker({
            element: el,
            anchor: isUserLocation || isCluster || isTerritoryReference ? 'center' : 'bottom-left',
          }).setLngLat([safeLng, safeLat]).addTo(map);

          current.set(marker.id, m);
          markerSignatures.set(marker.id, markerSignature);
        });
      };

      if (map.isStyleLoaded()) syncMarkers();
      else map.once('load', syncMarkers);
    }, [markersToRender, onMarkerClick, markerPresentation, markerSizing, extractBounds]);

    return (
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <div
          ref={containerRef}
          className={className}
          data-maplibre-adapter
          style={{ width: '100%', height: '100%' }}
          aria-label="Mapa interativo"
          role="application"
        />

        {controls?.search && (
          <MapControlsLayout position={controls.search.position ?? 'top-left'}>
            <MapSearchControl
              {...controls.search}
              entities={markers}
              onSearch={setSearchQuery}
              onResultSelect={(lat, lng) => {
                mapRef.current?.flyTo({ center: [lng, lat], zoom: 15, duration: 800 });
              }}
            />
          </MapControlsLayout>
        )}

        {/* Controles do canto superior direito - agrupados */}
        {(controls?.location?.enabled || controls?.territory?.enabled) && (
          <MapControlsLayout position="top-right">
            {controls?.location?.enabled && (
              <MapLocationControl
                {...controls.location}
                onRequestLocation={() => handleRequestLocation({ useCache: false })}
                isLoading={loadingLocation}
                error={locationError}
                permissionDenied={locationPermission === 'denied'}
                accuracy={locationAccuracy}
                hasLocation={!!userLocation}
                isHighAccuracy={isHighAccuracy}
              />
            )}
            {controls?.territory?.enabled && (
              <MapTerritoryControl {...controls.territory} resolved={resolved} />
            )}
          </MapControlsLayout>
        )}

        {/* Controle de camadas */}
        {controls?.layers?.enabled && (
          <MapControlsLayout position={controls.layers.position ?? 'bottom-left'}>
            <MapLayerControl
              {...controls.layers}
              visibleLayers={visibleLayers}
              onLayerToggle={handleLayerToggle}
            />
          </MapControlsLayout>
        )}

        {/* Controle de raio */}
        {radiusControl?.enabled && (
          <MapControlsLayout position="bottom-right">
            <MapRadiusControl
              initialRadius={radiusControl.initialRadius}
              minRadius={radiusControl.minRadius}
              maxRadius={radiusControl.maxRadius}
              onRadiusPreview={radiusControl.onRadiusPreview}
              onRadiusChange={radiusControl.onRadiusChange}
              onDisable={radiusControl.onDisable}
              isActive={radiusControl.isActive}
              counts={radiusControl.counts}
              visible={true}
            />
          </MapControlsLayout>
        )}
      </div>
    );
  }
);
