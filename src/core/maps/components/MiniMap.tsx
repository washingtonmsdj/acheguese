/**
 * MiniMap — Componente de mapa pequeno reutilizável
 *
 * Usa MapLibre GL JS com DEFAULT_TILE_STYLE e runtime canônico lazy.
 */

import { useEffect, useRef, useState } from 'react';
import type { Map as MapLibreMap, Marker as MapLibreMarker, Popup as MapLibrePopup } from "maplibre-gl";
import { loadMapLibreRuntime } from '@/core/maps/runtime/loadMapLibreRuntime';
import { DEFAULT_TILE_STYLE } from '@/shared/config/mapDefaults';
import { createMapPopupContent } from '@/shared/components/maps/mapPopupContent';
import { isValidCoordinates } from '@/core/maps/types';

export interface MiniMapProps {
  latitude: number;
  longitude: number;
  title?: string;
  description?: string;
  zoom?: number;
  height?: string;
  markerColor?: string;
  markerIcon?: string;
  routeCoordinates?: Array<[number, number]>;
  routeColor?: string;
  routeStartColor?: string;
  routeEndColor?: string;
  className?: string;
  showControls?: boolean;
  interactive?: boolean;
}

type MiniMapErrorEvent = {
  error?: {
    message?: string | null;
  } | null;
  preventDefault?: () => void;
};

// Lê a cor no próprio mapa: a página em volta pode redefinir a marca (a
// página da empresa usa a cor da categoria).
function resolveCssColorToken(token: string, scope: Element): string {
  const value = globalThis
    .getComputedStyle(scope)
    .getPropertyValue(token)
    .trim();

  if (!value) {
    throw new Error(`[MiniMap] visual SSOT token ausente: ${token}`);
  }

  return `hsl(${value})`;
}

export function MiniMap({
  latitude,
  longitude,
  title,
  description,
  zoom = 15,
  height = '280px',
  markerColor,
  markerIcon = '',
  routeCoordinates,
  routeColor,
  routeStartColor,
  routeEndColor,
  className = '',
  showControls = true,
  interactive = true,
}: MiniMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<MapLibreMarker | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Coordenada inválida/placeholder não vira pin inventado: sem mapa.
  const hasValidCoordinates = isValidCoordinates({ latitude, longitude });
  // Rota só é desenhada inteira e provada; ponto inválido não é pulado
  // (pular inventaria um trajeto que ninguém afirmou).
  const validRouteCoordinates =
    routeCoordinates &&
    routeCoordinates.length >= 2 &&
    routeCoordinates.every(([lng, lat]) =>
      isValidCoordinates({ latitude: lat, longitude: lng }),
    )
      ? routeCoordinates
      : undefined;
  const effectiveZoom =
    Number.isFinite(zoom) && zoom >= 0 && zoom <= 22 ? zoom : 15;

  useEffect(() => {
    if (!hasValidCoordinates) return;
    let disposed = false;
    const routeMarkers: MapLibreMarker[] = [];

    void (async () => {
      if (!containerRef.current || mapRef.current) return;
      const maplibregl = await loadMapLibreRuntime();
      if (disposed || !containerRef.current || mapRef.current) return;

      const resolvedMarkerColor = markerColor ?? resolveCssColorToken('--territory-brand', containerRef.current);
      const resolvedRouteColor = routeColor ?? resolveCssColorToken('--territory-brand-strong', containerRef.current);
      const resolvedRouteStartColor = routeStartColor ?? resolveCssColorToken('--territory-brand', containerRef.current);
      const resolvedRouteEndColor = routeEndColor ?? resolveCssColorToken('--territory-brand', containerRef.current);
      const resolvedOnImageColor = resolveCssColorToken('--territory-on-image', containerRef.current);

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: DEFAULT_TILE_STYLE.styleUrl,
        center: [longitude, latitude],
        zoom: effectiveZoom,
        attributionControl: false,
        interactive,
      });

      mapRef.current = map;

      map.setMissingStyleImageResolver((id: string) => {
        if (!map.hasImage(id)) {
          map.addImage(id, {
            width: 1,
            height: 1,
            data: new Uint8Array(4),
          });
        }
      });

      map.on('error', (event: MiniMapErrorEvent) => {
        const message = String(event?.error?.message || '');
        if (message.includes('Expected value to be of type number, but found null instead.')) {
          event?.preventDefault?.();
        }
      });

      if (showControls && interactive) {
        map.addControl(new maplibregl.NavigationControl(), 'top-right');
      }

      const el = document.createElement('div');
      el.style.cssText = [
        'width: 40px',
        'height: 40px',
        'display: flex',
        'align-items: center',
        'justify-content: center',
        'cursor: pointer',
      ].join(';');

      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '40');
      svg.setAttribute('height', '40');
      svg.setAttribute('viewBox', '0 0 40 40');
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

      const outerCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      outerCircle.setAttribute('cx', '20');
      outerCircle.setAttribute('cy', '20');
      outerCircle.setAttribute('r', '18');
      outerCircle.setAttribute('fill', resolvedMarkerColor);
      outerCircle.setAttribute('opacity', '0.2');

      const innerCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      innerCircle.setAttribute('cx', '20');
      innerCircle.setAttribute('cy', '20');
      innerCircle.setAttribute('r', '12');
      innerCircle.setAttribute('fill', resolvedMarkerColor);
      innerCircle.setAttribute('stroke', resolvedOnImageColor);
      innerCircle.setAttribute('stroke-width', '3');

      svg.appendChild(outerCircle);
      svg.appendChild(innerCircle);
      if (markerIcon) {
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', '20');
        text.setAttribute('y', '24');
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('font-size', '16');
        text.setAttribute('fill', resolvedOnImageColor);
        text.textContent = markerIcon;
        svg.appendChild(text);
      }
      el.appendChild(svg);

      let popup: MapLibrePopup | undefined;
      if (title || description) {
        popup = new maplibregl.Popup({
          offset: 25,
          closeButton: false,
          closeOnClick: false,
        }).setDOMContent(createMapPopupContent({ title, description }));
      }

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([longitude, latitude]);

      if (popup) marker.setPopup(popup);
      if (interactive && popup) {
        // Pin é operável por teclado, não só por clique/toque.
        el.setAttribute('role', 'button');
        el.setAttribute('tabIndex', '0');
        el.setAttribute(
          'aria-label',
          title ? `Ver detalhes de ${title}` : 'Ver detalhes da localização',
        );
        el.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            marker.togglePopup();
          }
        });
      } else {
        el.setAttribute('aria-hidden', 'true');
      }
      marker.addTo(map);
      markerRef.current = marker;

      const addRouteMarkers = () => {
        if (!validRouteCoordinates || validRouteCoordinates.length < 2 || disposed) return;

        const routeData: GeoJSON.Feature<GeoJSON.LineString> = {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: validRouteCoordinates,
          },
        };

        map.addSource('mini-map-route', { type: 'geojson', data: routeData });
        map.addLayer({
          id: 'mini-map-route-casing',
          type: 'line',
          source: 'mini-map-route',
          paint: { 'line-color': resolvedOnImageColor, 'line-width': 7, 'line-opacity': 0.9 },
        });
        map.addLayer({
          id: 'mini-map-route-line',
          type: 'line',
          source: 'mini-map-route',
          paint: { 'line-color': resolvedRouteColor, 'line-width': 4, 'line-opacity': 0.95 },
        });

        const createEndpoint = (color: string) => {
          const endpoint = document.createElement('div');
          endpoint.style.cssText = [
            'width: 24px',
            'height: 24px',
            `background: ${color}`,
            `border: 3px solid ${resolvedOnImageColor}`,
            'border-radius: 999px',
            'box-shadow: 0 2px 8px hsl(var(--territory-ink) / 0.25)',
          ].join(';');
          return endpoint;
        };

        const start = new maplibregl.Marker({ element: createEndpoint(resolvedRouteStartColor) })
          .setLngLat(validRouteCoordinates[0])
          .addTo(map);
        const end = new maplibregl.Marker({ element: createEndpoint(resolvedRouteEndColor) })
          .setLngLat(validRouteCoordinates[validRouteCoordinates.length - 1])
          .addTo(map);
        routeMarkers.push(start, end);

        const bounds = new maplibregl.LngLatBounds(validRouteCoordinates[0], validRouteCoordinates[0]);
        validRouteCoordinates.slice(1).forEach((coordinate) => bounds.extend(coordinate));
        map.fitBounds(bounds, { padding: 32, maxZoom: 15 });
      };

      map.once('load', addRouteMarkers);
    })().catch(() => {
      // Falha de runtime/token vira erro visível com retry,
      // nunca caixa vazia rotulada como mapa.
      if (!disposed) setLoadError(true);
    });

    return () => {
      disposed = true;
      routeMarkers.forEach((routeMarker) => routeMarker.remove());
      markerRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [hasValidCoordinates, latitude, longitude, title, description, effectiveZoom, markerColor, markerIcon, validRouteCoordinates, routeColor, routeStartColor, routeEndColor, showControls, interactive, attempt]);

  if (!hasValidCoordinates) {
    return (
      <div
        role="status"
        className={`relative flex w-full items-center justify-center bg-territory-raised px-4 text-center text-sm text-territory-muted ${className}`}
        style={{ height }}
      >
        {title
          ? `Localização indisponível para ${title}.`
          : 'Localização indisponível.'}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full bg-territory-raised ${className}`}
      style={{ height }}
      aria-label={title ? `Mapa mostrando localização de ${title}` : 'Mapa de localização'}
    >
      <div ref={containerRef} className="absolute inset-0" />
      {loadError ? (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-sm text-territory-muted"
        >
          <p>Não foi possível carregar o mapa.</p>
          <button
            type="button"
            className="rounded-full border border-territory-border px-3 py-1 text-territory-ink"
            onClick={() => {
              setLoadError(false);
              setAttempt((current) => current + 1);
            }}
          >
            Tentar novamente
          </button>
        </div>
      ) : null}
    </div>
  );
}
