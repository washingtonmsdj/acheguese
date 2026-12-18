/**
 * LocationPickerSheet — Sheet para seleção de localização no mapa.
 * Engine: MapLibre GL JS via runtime canônico lazy.
 * Geolocalização: useRobustGeolocation (SSOT compartilhado).
 */

import { useState, useRef, useEffect, useCallback } from "react";
import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import { loadMapLibreRuntime } from "@/core/maps/runtime/loadMapLibreRuntime";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { Check, Loader2, MapPin, Navigation } from "lucide-react";
import {
  DEFAULT_TILE_STYLE,
  MAP_DEFAULT_CENTER_LNGLAT,
} from "@/shared/config/mapDefaults";
import { useRobustGeolocation } from "@/shared/hooks/useRobustGeolocation";
import { isValidCoordinates } from "@/core/maps/types/core";
import type { GeolocationCoords } from "@/shared/hooks/useRobustGeolocation";

interface LocationPickerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (lat: number, lng: number) => void;
  initialLat?: number;
  initialLng?: number;
  inline?: boolean;
  requireAdjustment?: boolean;
  readOnly?: boolean;
  compact?: boolean;
  initialZoom?: number;
}

/**
 * Ponto comprovado: par completo, finito, dentro da faixa geográfica e fora
 * do placeholder (0,0). Coordenada parcial/inválida nunca vira pin — o mapa
 * abre na referência do território e confirmar exige ajuste explícito.
 */
export function isProvenPickerCoordinate(
  lat?: number | null,
  lng?: number | null,
): lat is number {
  return (
    lat != null &&
    lng != null &&
    isValidCoordinates({ latitude: lat, longitude: lng }) &&
    !(Math.abs(lat) < 0.000001 && Math.abs(lng) < 0.000001)
  );
}

function resolvePickerPosition(
  initialLat?: number,
  initialLng?: number,
): [number, number] {
  if (isProvenPickerCoordinate(initialLat, initialLng)) {
    return [initialLat, initialLng as number];
  }

  return [MAP_DEFAULT_CENTER_LNGLAT[1], MAP_DEFAULT_CENTER_LNGLAT[0]];
}

/** MapLibre pode devolver longitude fora de [-180, 180] ao cruzar cópias do mundo. */
function normalizeLongitude(lng: number): number {
  if (lng >= -180 && lng <= 180) return lng;
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

export function LocationPickerSheet({
  open,
  onOpenChange,
  onConfirm,
  initialLat,
  initialLng,
  inline = false,
  requireAdjustment = false,
  readOnly = false,
  compact = false,
  initialZoom = 16,
}: LocationPickerSheetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<MapLibreMarker | null>(null);
  // Ponto escolhido pelo usuário antes de o mapa carregar (ex.: GPS) não pode
  // ser sobrescrito pela posição inicial quando o runtime finalmente abre.
  const userPointRef = useRef<[number, number] | null>(null);
  const resetKeyRef = useRef<string | null>(null);
  const [position, setPosition] = useState<[number, number]>(() =>
    resolvePickerPosition(initialLat, initialLng),
  );
  const [ready, setReady] = useState(false);
  const [adjusted, setAdjusted] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [invalidGeolocation, setInvalidGeolocation] = useState(false);

  const hasProvenInitial = isProvenPickerCoordinate(initialLat, initialLng);
  const hasInvalidInitial =
    (initialLat != null || initialLng != null) && !hasProvenInitial;
  // Sem ponto comprovado, o centro padrão é só referência visual: confirmar
  // sem ajustar gravaria a referência do território como se fosse o local.
  const needsAdjustment = requireAdjustment || !hasProvenInitial;
  const hasConfirmedPoint = hasProvenInitial || adjusted;

  const handleGeolocationSuccess = useCallback((coords: GeolocationCoords) => {
    const { latitude: lat, longitude: lng } = coords;
    if (!isProvenPickerCoordinate(lat, lng)) {
      setInvalidGeolocation(true);
      return;
    }
    setInvalidGeolocation(false);
    userPointRef.current = [lat, lng];
    mapRef.current?.flyTo({ center: [lng, lat], zoom: 17, duration: 800 });
    markerRef.current?.setLngLat([lng, lat]);
    setPosition([lat, lng]);
    setAdjusted(true);
  }, []);

  const {
    loading: locatingUser,
    error: geolocationError,
    requestLocation,
  } = useRobustGeolocation({
    useCache: false,
    onSuccess: handleGeolocationSuccess,
  });

  useEffect(() => {
    if (!open && !inline) {
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
      setReady(false);
      return;
    }

    let disposed = false;
    setReady(false);
    setLoadError(false);
    const resetKey = `${initialLat ?? ""}|${initialLng ?? ""}`;
    if (resetKeyRef.current !== resetKey) {
      resetKeyRef.current = resetKey;
      userPointRef.current = null;
      setAdjusted(false);
      setPosition(resolvePickerPosition(initialLat, initialLng));
    }
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          if (!containerRef.current || mapRef.current) return;
          const maplibregl = await loadMapLibreRuntime();
          if (disposed || !containerRef.current || mapRef.current) return;

          const [startLat, startLng] =
            userPointRef.current ??
            resolvePickerPosition(initialLat, initialLng);

          const map = new maplibregl.Map({
            container: containerRef.current,
            style: DEFAULT_TILE_STYLE.styleUrl,
            center: [startLng, startLat],
            zoom: initialZoom,
            interactive: !readOnly,
            attributionControl: false,
          });

          if (!readOnly)
            map.addControl(
              new maplibregl.NavigationControl({ showCompass: false }),
              inline ? "bottom-right" : "top-left",
            );
          map.addControl(
            new maplibregl.AttributionControl({ compact: true }),
            "bottom-left",
          );

          map.on("load", () => {
            if (disposed) return;
            const primary = getComputedStyle(containerRef.current!)
              .getPropertyValue("--primary")
              .trim();
            // Somente leitura sem ponto comprovado não exibe pin: o centro
            // padrão é referência do território, não a localização do item.
            if (
              readOnly &&
              !userPointRef.current &&
              !isProvenPickerCoordinate(initialLat, initialLng)
            ) {
              setReady(true);
              return;
            }
            const marker = new maplibregl.Marker({
              color: `hsl(${primary})`,
              scale: 0.9,
              draggable: !readOnly,
              anchor: "bottom",
            })
              .setLngLat([startLng, startLat])
              .addTo(map);

            if (!readOnly) {
              marker.on("dragend", () => {
                const { lat, lng } = marker.getLngLat();
                userPointRef.current = [lat, normalizeLongitude(lng)];
                setPosition(userPointRef.current);
                setAdjusted(true);
              });

              map.on("click", (event) => {
                const lng = normalizeLongitude(event.lngLat.lng);
                marker.setLngLat([lng, event.lngLat.lat]);
                userPointRef.current = [event.lngLat.lat, lng];
                setPosition(userPointRef.current);
                setAdjusted(true);
              });
            }

            markerRef.current = marker;
            setPosition(userPointRef.current ?? [startLat, startLng]);
            setReady(true);
          });

          mapRef.current = map;
        } catch {
          // Falha de runtime não é "carregando para sempre": erro com retry.
          if (!disposed) setLoadError(true);
        }
      })();
    }, 300);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      markerRef.current?.remove();
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [open, inline, initialLat, initialLng, readOnly, initialZoom, retryNonce]);

  const centerOnUser = useCallback(() => {
    void requestLocation({ useCache: false });
  }, [requestLocation]);

  const mapSurface = (
    <>
      <div
        className={`relative w-full ${compact ? "h-[220px] min-h-[200px]" : "h-[220px] min-h-[210px] sm:h-[240px] lg:h-[260px]"}`}
      >
        <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
        {!readOnly && (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            className={`absolute top-3 ${inline ? "left-3" : "right-3"} z-10 h-11 w-11 rounded-xl shadow-lg`}
            onClick={centerOnUser}
            disabled={locatingUser}
            aria-label="Usar minha localização atual"
          >
            {locatingUser ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Navigation className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        )}
        {!ready && !loadError && (
          <div className="absolute inset-0 flex items-center justify-center bg-secondary/50 z-20">
            <p className="text-sm text-muted-foreground animate-pulse">
              Carregando mapa...
            </p>
          </div>
        )}
        {loadError && (
          <div
            role="alert"
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-secondary/80 px-4 text-center"
          >
            <p className="text-sm text-foreground">
              Não foi possível carregar o mapa.
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setRetryNonce((nonce) => nonce + 1)}
            >
              Tentar novamente
            </Button>
          </div>
        )}
        {readOnly && ready && !hasProvenInitial && (
          <p
            role="status"
            className="absolute inset-x-3 bottom-3 z-10 rounded-lg bg-card/95 px-3 py-2 text-xs text-muted-foreground shadow"
          >
            Ponto ainda não confirmado — o mapa mostra apenas a referência do
            território.
          </p>
        )}
      </div>
      {!readOnly && hasInvalidInitial && !adjusted && (
        <p
          role="alert"
          className="border-t bg-card px-3 pt-3 text-xs text-destructive sm:px-4"
        >
          A coordenada inicial é inválida e foi ignorada. Ajuste o pin no mapa
          para confirmar o local.
        </p>
      )}
      {!readOnly && (geolocationError || invalidGeolocation) && (
        <p
          role="alert"
          className="border-t bg-card px-3 pt-3 text-xs text-destructive sm:px-4"
        >
          {invalidGeolocation
            ? "A localização obtida é inválida e foi ignorada. Ajuste o pin manualmente."
            : geolocationError}
        </p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3 border-t bg-card px-3 py-3 sm:px-4">
          <p className="flex flex-[1_0_80px] items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
            {hasConfirmedPoint ? (
              <span className="tabular-nums">
                <span className="block">{position[0].toFixed(5)}</span>
                <span className="block">{position[1].toFixed(5)}</span>
              </span>
            ) : (
              <span>Ponto não confirmado — ajuste o pin</span>
            )}
          </p>
          <Button
            type="button"
            disabled={!ready || (needsAdjustment && !adjusted)}
            onClick={() => {
              onConfirm(position[0], position[1]);
              if (!inline) onOpenChange(false);
            }}
            size="sm"
            className="min-h-11 shrink-0 rounded-full px-3 text-xs sm:px-5 sm:text-sm"
          >
            <Check className="mr-1.5 h-4 w-4" />
            {inline ? "Confirmar ponto" : "Confirmar local"}
          </Button>
        </div>
      )}
    </>
  );

  if (inline)
    return (
      <section
        className="overflow-hidden rounded-xl border bg-card"
        aria-label={
          readOnly
            ? "Prévia da localização da empresa no mapa"
            : "Ajuste o ponto da empresa no mapa"
        }
      >
        {mapSurface}
      </section>
    );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="h-[85vh] p-0 rounded-t-2xl">
        <SheetHeader className="px-4 pt-4 pb-2">
          <SheetTitle className="font-display text-base">
            Marcar localização
          </SheetTitle>
          <SheetDescription className="text-xs">
            Arraste o pin ou toque no mapa para posicionar
          </SheetDescription>
        </SheetHeader>

        {mapSurface}
      </SheetContent>
    </Sheet>
  );
}
