/**
 * RideTrackingMap — mapa de rastreamento de corrida com localização em tempo real.
 * Engine: MapLibre GL JS via SSOT de mapa.
 */
import { memo, useEffect, useRef, useState } from 'react';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  Marker as MapLibreMarker,
} from 'maplibre-gl';
import { Clock, Loader2, MapPin, Navigation, RefreshCw } from 'lucide-react';

import { DEFAULT_CAMERA, DEFAULT_TILE_STYLE } from '@/core/maps/providers/MapProvider';
import { loadMapLibreRuntime } from '@/core/maps/runtime/loadMapLibreRuntime';
import { MOBILITY_MAP_VISUALS } from '@/core/mobility/constants/mapVisuals';
import {
  useDriverLocation,
  type DriverLocationData,
} from '@/core/mobility/hooks/useDriverLocation';
import {
  assessDriverLocationFreshness,
  formatDriverLocationAge,
  resolveDriverLocationStatusLabel,
} from '@/core/mobility/hooks/driverLocationFreshness';
import { createMobilityMapMarkerElement } from '@/core/mobility/utils/createMobilityMapMarkerElement';
import { resolveRideEtaDisplay } from '@/core/mobility/hooks/rideEta';
import { routingService } from '@/core/routing';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent } from '@/shared/components/ui/card';
import { cn } from '@/shared/utils/cn';
import { logger } from '@/shared/utils/logger';

interface RideTrackingMapProps {
  driverProfileId: string;
  rideId?: string;
  destinationLat?: number;
  destinationLon?: number;
  originLat?: number;
  originLon?: number;
  className?: string;
  showETA?: boolean;
  compact?: boolean;
  compactFill?: boolean;
  mode?: 'live' | 'snapshot';
  locationOverride?: DriverLocationData;
  compactStatusLabel?: string;
  showSnapshotOverlay?: boolean;
}

export const RideTrackingMap = memo(function RideTrackingMap({
  driverProfileId,
  rideId,
  destinationLat,
  destinationLon,
  originLat,
  originLon,
  className,
  showETA = true,
  compact = false,
  compactFill = false,
  mode = 'live',
  locationOverride,
  compactStatusLabel,
  showSnapshotOverlay = true,
}: RideTrackingMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const driverMarkerRef = useRef<MapLibreMarker | null>(null);
  const maplibreRuntimeRef = useRef<typeof import('maplibre-gl') | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapInitializationError, setMapInitializationError] = useState(false);
  const [mapRetryKey, setMapRetryKey] = useState(0);

  const {
    location,
    etaState,
    loading,
    error,
    hasLiveUpdate,
    calculateETA,
    refetch,
  } = useDriverLocation({
    driverProfileId,
    rideId,
    enabled: true,
    subscribe: mode === 'live',
  });

  const displayLocation = locationOverride ?? location;

  // Idade anda sem evento novo (override/snapshot inclusos): reavalia o
  // frescor periodicamente para "ao vivo" expirar na tela (onda288B).
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  const displayFreshness = displayLocation
    ? assessDriverLocationFreshness(displayLocation.timestamp, nowMs)
    : { state: 'unknown' as const, ageMs: null };
  // Override e snapshot nunca afirmam live; posição velha/idade
  // desconhecida também não, mesmo com evidência realtime anterior.
  const displayHasLiveUpdate =
    mode === 'live' &&
    !locationOverride &&
    hasLiveUpdate &&
    displayFreshness.state === 'fresh';

  useEffect(() => {
    const map = mapRef.current;
    if (
      !map ||
      !mapReady ||
      originLat == null ||
      originLon == null ||
      destinationLat == null ||
      destinationLon == null
    ) {
      return;
    }

    let cancelled = false;

    const loadRoute = async () => {
      try {
        const routeResponse = await routingService.calculateRoute({
          origin: { latitude: originLat, longitude: originLon },
          destination: {
            latitude: destinationLat,
            longitude: destinationLon,
          },
          options: {
            profile: 'car',
            alternatives: false,
          },
        });

        if (cancelled || !mapRef.current) return;

        const route = routeResponse.primaryRoute;
        const coordinates = route.geometry.map((coord) => [
          coord.longitude,
          coord.latitude,
        ]);
        const liveMap = mapRef.current;

        if (liveMap.getSource('route-real')) {
          (liveMap.getSource('route-real') as GeoJSONSource).setData({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates },
            properties: {},
          });
        } else {
          liveMap.addSource('route-real', {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: { type: 'LineString', coordinates },
              properties: {},
            },
          });
          liveMap.addLayer(
            {
              id: 'route-real-line',
              type: 'line',
              source: 'route-real',
              paint: {
                'line-color': MOBILITY_MAP_VISUALS.route.color,
                'line-width': MOBILITY_MAP_VISUALS.route.width,
                'line-opacity': MOBILITY_MAP_VISUALS.route.opacity,
              },
            },
            'driver-path-line',
          );
        }
      } catch (routeError) {
        logger.error('[RideTrackingMap] Erro ao carregar rota real:', routeError);
      }
    };

    void loadRoute();
    return () => {
      cancelled = true;
    };
  }, [mapReady, originLat, originLon, destinationLat, destinationLon]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let disposed = false;
    let initialLoadCompleted = false;
    setMapInitializationError(false);

    const resetMapRuntime = (updateReadyState = true) => {
      driverMarkerRef.current?.remove();
      driverMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      maplibreRuntimeRef.current = null;
      if (updateReadyState) setMapReady(false);
    };

    const failMapInitialization = (initializationError: unknown) => {
      if (disposed) return;
      logger.error(
        '[RideTrackingMap] Falha ao inicializar MapLibre:',
        initializationError,
      );
      resetMapRuntime();
      setMapInitializationError(true);
    };

    const initializeMap = async () => {
      const maplibregl = await loadMapLibreRuntime();
      if (disposed || !containerRef.current || mapRef.current) return;

      maplibreRuntimeRef.current = maplibregl;
      const centerLng = originLon ?? destinationLon ?? DEFAULT_CAMERA.center[0];
      const centerLat = originLat ?? destinationLat ?? DEFAULT_CAMERA.center[1];

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: DEFAULT_TILE_STYLE.styleUrl,
        center: [centerLng, centerLat],
        zoom: 14,
        attributionControl: false,
      });
      mapRef.current = map;

      map.addControl(
        new maplibregl.AttributionControl({ compact: true }),
        'bottom-left',
      );
      if (compact) map.addControl(new maplibregl.FullscreenControl(), 'top-right');

      map.on('error', (event) => {
        if (disposed || initialLoadCompleted) return;
        failMapInitialization(event.error ?? new Error('MapLibre runtime error'));
      });

      map.on('load', () => {
        if (disposed) return;
        try {
          map.addSource('driver-path', {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: { type: 'LineString', coordinates: [] },
              properties: {},
            },
          });
          map.addLayer({
            id: 'driver-path-line',
            type: 'line',
            source: 'driver-path',
            paint: {
              'line-color': MOBILITY_MAP_VISUALS.markers.driver.color,
              'line-width': MOBILITY_MAP_VISUALS.route.width,
              'line-opacity': MOBILITY_MAP_VISUALS.route.opacity,
            },
          });

          if (originLat != null && originLon != null) {
            const element = createMobilityMapMarkerElement('origin');
            new maplibregl.Marker({ element })
              .setLngLat([originLon, originLat])
              .addTo(map);
          }
          if (destinationLat != null && destinationLon != null) {
            const element = createMobilityMapMarkerElement('destination');
            new maplibregl.Marker({ element })
              .setLngLat([destinationLon, destinationLat])
              .addTo(map);
          }

          if (
            originLat != null &&
            originLon != null &&
            destinationLat != null &&
            destinationLon != null
          ) {
            map.fitBounds(
              [
                [
                  Math.min(originLon, destinationLon),
                  Math.min(originLat, destinationLat),
                ],
                [
                  Math.max(originLon, destinationLon),
                  Math.max(originLat, destinationLat),
                ],
              ],
              { padding: 60 },
            );
          }

          initialLoadCompleted = true;
          setMapReady(true);
        } catch (loadError) {
          failMapInitialization(loadError);
        }
      });
    };

    void initializeMap().catch(failMapInitialization);

    return () => {
      disposed = true;
      resetMapRuntime(false);
    };
  }, [
    compact,
    destinationLat,
    destinationLon,
    mapRetryKey,
    originLat,
    originLon,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRuntimeRef.current;
    if (!map || !maplibregl || !mapReady || !displayLocation) return;

    const lngLat: [number, number] = [
      displayLocation.longitude,
      displayLocation.latitude,
    ];

    if (driverMarkerRef.current) {
      driverMarkerRef.current.setLngLat(lngLat);
    } else {
      const element = createMobilityMapMarkerElement('driver', 'driver');
      element.style.display = 'flex';
      element.style.alignItems = 'center';
      element.style.justifyContent = 'center';

      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', MOBILITY_MAP_VISUALS.markerBorder.color);
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');

      for (const [cx, cy, r] of [
        [5.5, 17.5, 3.5],
        [18.5, 17.5, 3.5],
        [15, 5, 1],
      ]) {
        const circle = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'circle',
        );
        circle.setAttribute('cx', String(cx));
        circle.setAttribute('cy', String(cy));
        circle.setAttribute('r', String(r));
        svg.appendChild(circle);
      }

      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M12 17.5V14l-3-3 4-3 2 3h2');
      svg.appendChild(path);
      element.appendChild(svg);
      driverMarkerRef.current = new maplibregl.Marker({ element })
        .setLngLat(lngLat)
        .addTo(map);
    }

    const driverPathSource = map.getSource('driver-path');
    if (driverPathSource) {
      const coordinates = [
        originLat != null && originLon != null ? [originLon, originLat] : null,
        [displayLocation.longitude, displayLocation.latitude],
        destinationLat != null && destinationLon != null
          ? [destinationLon, destinationLat]
          : null,
      ].filter(
        (coordinate): coordinate is [number, number] => coordinate !== null,
      );
      if (coordinates.length >= 2) {
        (driverPathSource as GeoJSONSource).setData({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates },
          properties: {},
        });
      }
    }

    map.easeTo({ center: lngLat, duration: 500 });
    // Snapshot/override não calculam ETA: ele não seria exibível como atual.
    if (
      mode === 'live' &&
      !locationOverride &&
      destinationLat != null &&
      destinationLon != null
    ) {
      void calculateETA(destinationLat, destinationLon);
    }
  }, [
    calculateETA,
    destinationLat,
    destinationLon,
    displayLocation,
    locationOverride,
    mapReady,
    mode,
    originLat,
    originLon,
  ]);

  if (loading && !displayLocation) {
    return (
      <Card className={cn('border', className)}>
        <CardContent className="flex items-center justify-center py-12">
          <div className="flex flex-col items-center gap-3">
            <Loader2
              className="h-8 w-8 animate-spin text-category-mobility-text"
              aria-hidden="true"
            />
            <p className="text-sm text-muted-foreground">Carregando localização...</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className={cn('border border-destructive/30', className)}>
        <CardContent className="flex items-center justify-center py-12">
          <div className="flex flex-col items-center gap-3 text-center">
            <MapPin className="h-8 w-8 text-destructive" aria-hidden="true" />
            <p className="text-sm text-destructive">Erro ao carregar localização</p>
            <Button size="sm" variant="outline" onClick={() => void refetch()}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Tentar novamente
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!displayLocation) {
    return (
      <Card className={cn('border', className)}>
        <CardContent className="flex items-center justify-center py-12">
          <div className="flex flex-col items-center gap-3 text-center">
            <MapPin className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">Localização não disponível</p>
            <p className="text-xs text-muted-foreground">
              O motorista ainda não compartilhou sua localização.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (mapInitializationError) {
    return (
      <Card className={cn('border border-destructive/30', className)}>
        <CardContent className="flex items-center justify-center py-12">
          <div className="flex max-w-sm flex-col items-center gap-3 text-center">
            <MapPin className="h-8 w-8 text-destructive" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                Não foi possível carregar o mapa
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Sua posição foi obtida, mas a visualização do mapa falhou.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMapRetryKey((current) => current + 1)}
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Recarregar mapa
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // ETA só é exibido como atual se for do destino exibido, estiver fresco
  // e o rastreamento estiver ao vivo sobre a posição rastreada (snapshot e
  // locationOverride não afirmam ETA atual). Erro/stale têm rótulo próprio.
  const etaDisplay = resolveRideEtaDisplay(etaState, {
    nowMs: Date.now(),
    destinationLat,
    destinationLon,
    trackingLive: mode === 'live' && !locationOverride,
  });
  const etaObj = etaDisplay.kind === 'ready' ? etaDisplay.eta : null;
  const etaMinutos = etaObj?.eta_minutes ?? null;
  const etaDistanciaKm = etaObj?.distance_km ?? null;
  const etaIndisponivelLabel =
    etaDisplay.kind === 'error'
      ? 'ETA indisponível'
      : etaDisplay.kind === 'stale'
        ? 'ETA desatualizado'
        : null;
  const liveStatusLabel = resolveDriverLocationStatusLabel({
    freshness: displayFreshness,
    hasLiveEvidence: displayHasLiveUpdate,
    snapshot: mode === 'snapshot',
  });

  return (
    <Card
      className={cn(
        'border border-category-mobility/30',
        compact && 'relative overflow-hidden',
        compactFill && 'flex min-h-0 flex-1 flex-col',
        className,
      )}
    >
      <CardContent
        className={cn(
          'p-0',
          compact && 'relative',
          compactFill && 'flex min-h-0 flex-1 flex-col',
        )}
      >
        {!compact ? (
          <div className="border-b border-border bg-category-mobility/5 p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-2">
                <div className="relative">
                  <Navigation
                    className="h-5 w-5 text-category-mobility-text"
                    aria-hidden="true"
                  />
                  {displayHasLiveUpdate ? (
                    <span
                      className="absolute -right-1 -top-1 h-2 w-2 animate-pulse rounded-full bg-success"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-foreground">
                    {displayHasLiveUpdate
                      ? 'Rastreamento em tempo real'
                      : 'Última posição do motorista'}
                  </h3>
                  <p className="text-xs text-muted-foreground">{liveStatusLabel}</p>
                </div>
              </div>

              {showETA && !etaObj && etaIndisponivelLabel ? (
                <p className="shrink-0 text-xs font-medium text-muted-foreground">
                  {etaIndisponivelLabel}
                </p>
              ) : null}
              {showETA && etaObj ? (
                <div className="flex shrink-0 items-center gap-2">
                  <Clock
                    className="h-4 w-4 text-category-mobility-text"
                    aria-hidden="true"
                  />
                  <div className="text-right">
                    <p className="text-sm font-bold text-category-mobility-text">
                      {etaMinutos} min
                    </p>
                    {etaDistanciaKm !== null ? (
                      <p className="text-xs text-muted-foreground">
                        {etaDistanciaKm.toFixed(1)} km
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {compact ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-3">
            <Badge className="border border-border bg-background/95 text-foreground shadow-sm">
              {/* Rótulo do consumidor (metadado) não sobrescreve o veredito
                  de frescor: posição velha/idade desconhecida é rotulada
                  como tal, nunca como ao vivo por metadado. */}
              {displayFreshness.state === 'fresh'
                ? (compactStatusLabel ?? liveStatusLabel)
                : liveStatusLabel}
            </Badge>
            {showETA && etaObj ? (
              <Badge className="border border-border bg-background/95 text-foreground shadow-sm">
                <Clock className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                {etaMinutos} min
              </Badge>
            ) : showETA && etaIndisponivelLabel ? (
              <Badge className="border border-border bg-background/95 text-foreground shadow-sm">
                {etaIndisponivelLabel}
              </Badge>
            ) : null}
          </div>
        ) : null}

        <div
          ref={containerRef}
          className={cn(
            'w-full',
            compact
              ? compactFill
                ? 'min-h-[18rem] flex-1'
                : 'h-56 sm:h-60'
              : 'h-64',
          )}
        />

        {compact && mode === 'snapshot' && showSnapshotOverlay && displayLocation ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full border border-dashed border-territory-brand/60 bg-territory-info/5">
              <Badge className="border border-territory-brand/20 bg-background/95 text-[0.625rem] font-semibold text-territory-ink shadow-sm">
                Última posição
              </Badge>
            </div>
          </div>
        ) : null}

        {!compact ? (
          <div className="pointer-events-none absolute bottom-12 left-4 flex gap-2">
            {displayFreshness.state === 'fresh' &&
            displayLocation.speed != null &&
            displayLocation.speed > 0 ? (
              <Badge
                variant="outline"
                className="border-border bg-background/90 text-foreground shadow-sm"
              >
                <Navigation className="mr-1 h-3 w-3" aria-hidden="true" />
                {Math.round(displayLocation.speed)} km/h
              </Badge>
            ) : null}
            {displayLocation.accuracy != null ? (
              <Badge
                variant="outline"
                className="border-border bg-background/90 text-foreground shadow-sm"
              >
                ±{Math.round(displayLocation.accuracy)}m
              </Badge>
            ) : null}
          </div>
        ) : null}

        {!compact ? (
          <div className="flex items-center justify-between border-t border-border bg-muted/30 p-3 text-xs">
            <span className="text-muted-foreground">
              {displayFreshness.state === 'unknown'
                ? 'Posição sem idade conhecida'
                : `Posição atualizada ${formatDriverLocationAge(displayFreshness.ageMs)}`}
            </span>
            <span className="text-muted-foreground">{liveStatusLabel}</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
});
