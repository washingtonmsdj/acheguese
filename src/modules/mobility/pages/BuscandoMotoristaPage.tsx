/**
 * BuscandoMotoristaPage — Tela de busca de motorista.
 * Mobile-first, responsiva, fullscreen.
 *
 * Layout:
 * - Mobile: mapa ocupa ~60vh, bottom sheet fixo na base
 * - Desktop (md+): mapa à esquerda, painel à direita (split view)
 */
import { logger } from '@/shared/utils/logger';
import { useCallback, useEffect, useRef, memo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { Map as MapLibreMap } from "maplibre-gl";
import { motion, useReducedMotion } from "framer-motion";
import { MOTION_DURATION_S, MOTION_EXPRESSIVE_DURATION_S } from '@/shared/constants/motion';
import { ArrowLeft, Navigation, X, Car } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { useMobilidade } from "@/modules/mobility/hooks/useMobilidade";
import type { RideSearchStatus } from "@/modules/mobility/hooks/useRideSearch";
import { getRideWithAddresses } from "@/core/mobility/services/mobility.ride-read-queries";
import { mobilityRoutes } from "@/core/mobility/routes/mobilityRoutes";
import { DEFAULT_CAMERA, DEFAULT_TILE_STYLE } from "@/core/maps/providers/MapProvider";
import { loadMapLibreRuntime } from "@/core/maps/runtime/loadMapLibreRuntime";
import {
  MOBILITY_MAP_VISUALS,
  MOBILITY_QUERY_KEYS,
  TIMEOUTS,
} from "@/core/mobility/constants";
import { BUSCANDO_MOTORISTA_PAGE_LABELS } from "@/core/mobility/constants/buscandoMotoristaPageLabels";
import { createMobilityMapMarkerElement } from "@/core/mobility/utils/createMobilityMapMarkerElement";
import { MobilityScope, RideRibbon } from "../components/identity";
import { PassengerSearchStatus } from "../components/PassengerSearchStatus";
import { routingService } from "@/core/routing/instance";
import { CancelRideConfirmDialog } from "../components/CancelRideConfirmDialog";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";

const RouteMap = memo(function RouteMap({
  originLat,
  originLng,
  destinationLat,
  destinationLng,
}: {
  originLat?: number;
  originLng?: number;
  destinationLat?: number;
  destinationLng?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    let disposed = false;

    const initializeMap = async () => {
      const maplibregl = await loadMapLibreRuntime();
      if (disposed || !containerRef.current || mapRef.current) return;

      const centerLng = originLng ?? destinationLng ?? DEFAULT_CAMERA.center[0];
      const centerLat = originLat ?? destinationLat ?? DEFAULT_CAMERA.center[1];

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: DEFAULT_TILE_STYLE.styleUrl,
        center: [centerLng, centerLat],
        zoom: 13,
        attributionControl: false,
        interactive: true,
      });
      mapRef.current = map;

      map.addControl(
        new maplibregl.AttributionControl({ compact: true }),
        "bottom-left",
      );

      map.on("load", () => {
        if (disposed) return;

        if (originLat != null && originLng != null) {
          const element = createMobilityMapMarkerElement("origin", "compact");
          new maplibregl.Marker({ element })
            .setLngLat([originLng, originLat])
            .addTo(map);
        }

        if (destinationLat != null && destinationLng != null) {
          const element = createMobilityMapMarkerElement("destination", "compact");
          new maplibregl.Marker({ element })
            .setLngLat([destinationLng, destinationLat])
            .addTo(map);
        }

        if (
          originLat != null &&
          originLng != null &&
          destinationLat != null &&
          destinationLng != null
        ) {
          routingService
            .calculateRoute({
              origin: { latitude: originLat, longitude: originLng },
              destination: { latitude: destinationLat, longitude: destinationLng },
              options: { profile: 'car', alternatives: false },
            })
            .then((routeResponse) => {
              if (disposed || !routeResponse.routes || routeResponse.routes.length === 0) {
                if (!disposed) logger.warn(BUSCANDO_MOTORISTA_PAGE_LABELS.LOG_NO_ROUTE);
                return;
              }

              const route = routeResponse.routes[0];
              const coordinates = route.geometry.map((coord) => [
                coord.longitude,
                coord.latitude,
              ]);

              map.addSource('route-real', {
                type: 'geojson',
                data: {
                  type: 'Feature',
                  geometry: {
                    type: 'LineString',
                    coordinates,
                  },
                  properties: {},
                },
              });

              map.addLayer({
                id: 'route-real-line',
                type: 'line',
                source: 'route-real',
                paint: {
                  'line-color': MOBILITY_MAP_VISUALS.route.color,
                  'line-width': MOBILITY_MAP_VISUALS.route.width,
                  'line-opacity': MOBILITY_MAP_VISUALS.route.opacity,
                },
              });

              const bounds = new maplibregl.LngLatBounds();
              coordinates.forEach((coord) => bounds.extend(coord as [number, number]));
              map.fitBounds(bounds, {
                padding: { top: 80, bottom: 80, left: 40, right: 40 },
                duration: 1000,
              });

              logger.debug(BUSCANDO_MOTORISTA_PAGE_LABELS.LOG_ROUTE_SUCCESS);
            })
            .catch((error) => {
              if (disposed) return;
              logger.error(BUSCANDO_MOTORISTA_PAGE_LABELS.LOG_ROUTE_ERROR, error);
              map.fitBounds(
                [
                  [
                    Math.min(originLng, destinationLng) - 0.015,
                    Math.min(originLat, destinationLat) - 0.015,
                  ],
                  [
                    Math.max(originLng, destinationLng) + 0.015,
                    Math.max(originLat, destinationLat) + 0.015,
                  ],
                ],
                {
                  padding: { top: 80, bottom: 80, left: 40, right: 40 },
                  duration: 1000,
                },
              );
            });
        }
      });
    };

    void initializeMap().catch((error) => {
      if (!disposed) {
        logger.error('[BuscandoMotoristaPage] Falha ao inicializar MapLibre:', error);
      }
    });

    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [originLat, originLng, destinationLat, destinationLng]);

  return <div ref={containerRef} className="w-full h-full" />;
});

function SearchPanel({
  originText,
  destinationText,
  suggestedPrice,
  onCancel,
}: {
  originText: string;
  destinationText: string;
  suggestedPrice?: number;
  onCancel: () => void;
}) {
  // MotionConfig reducedMotion="user" desliga transform/layout, nao
  // opacidade: sem isto os pontos pulsam opacity em repeat Infinity
  // sob prefers-reduced-motion. Guard: motion-infinite-reduced.
  const reduceMotion = useReducedMotion();
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-3 mb-5">
        <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
          <motion.div
            animate={{ rotate: reduceMotion ? 0 : 360 }}
            transition={
              reduceMotion
                ? { duration: MOTION_DURATION_S.instant }
                : { duration: 2, repeat: Infinity, ease: "linear" }
            }
          >
            <Navigation className="h-5 w-5 text-primary" />
          </motion.div>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-foreground">{BUSCANDO_MOTORISTA_PAGE_LABELS.SEARCH_TITLE}</p>
          <p className="text-xs text-muted-foreground">
            {BUSCANDO_MOTORISTA_PAGE_LABELS.SEARCH_SUBTITLE}
          </p>
        </div>
        <div className="flex gap-1 flex-shrink-0">
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="w-2 h-2 rounded-full bg-primary"
              animate={{ opacity: reduceMotion ? 1 : [0.3, 1, 0.3] }}
              transition={
                reduceMotion
                  ? { duration: MOTION_DURATION_S.instant }
                  : { duration: 1.2, repeat: Infinity, delay: i * 0.2 }
              }
            />
          ))}
        </div>
      </div>

      <div className="bg-secondary/50 rounded-2xl p-4 mb-5 flex-1">
        <div className="flex items-start gap-3">
          <div className="flex flex-col items-center gap-1 pt-0.5 flex-shrink-0">
            <div
              className="w-3 h-3 rounded-full"
              style={{ backgroundColor: MOBILITY_MAP_VISUALS.markers.origin.color }}
            />
            <div className="w-0.5 flex-1 min-h-[24px] bg-border" />
            <div
              className="w-3 h-3 rounded-sm"
              style={{ backgroundColor: MOBILITY_MAP_VISUALS.markers.destination.color }}
            />
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <p className="text-sm text-muted-foreground mb-0.5">
                {BUSCANDO_MOTORISTA_PAGE_LABELS.ROUTE_ORIGIN_LABEL}
              </p>
              <p className="text-sm font-medium text-foreground line-clamp-2">
                {originText}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground mb-0.5">
                {BUSCANDO_MOTORISTA_PAGE_LABELS.ROUTE_DESTINATION_LABEL}
              </p>
              <p className="text-sm font-medium text-foreground line-clamp-2">
                {destinationText}
              </p>
            </div>
          </div>
        </div>

        {parseFareMoney(suggestedPrice) != null && (
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
            <span className="text-xs text-muted-foreground">{BUSCANDO_MOTORISTA_PAGE_LABELS.PRICE_LABEL}</span>
            <span className="text-sm font-bold text-foreground">
              {BUSCANDO_MOTORISTA_PAGE_LABELS.PRICE_FORMAT(parseFareMoney(suggestedPrice) as number)}
            </span>
          </div>
        )}
      </div>

      <Button
        variant="outline"
        className="w-full rounded-2xl h-12 border-destructive/30 text-destructive hover:bg-destructive/10 font-semibold"
        onClick={onCancel}
      >
        <X className="h-4 w-4 mr-2" />
        {BUSCANDO_MOTORISTA_PAGE_LABELS.BUTTON_CANCEL}
      </Button>
    </div>
  );
}

export default function BuscandoMotoristaPage() {
  const { rideId } = useParams<{ rideId: string }>();
  const navigate = useNavigate();
  const { cancelRide } = useMobilidade();
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [liveRideStatus, setLiveRideStatus] = useState<string | null>(null);

  const {
    data: ride,
    isError: rideLoadError,
    isLoading: rideLoading,
    refetch: refetchRide,
  } = useQuery({
    queryKey: MOBILITY_QUERY_KEYS.rideBuscando(rideId!),
    queryFn: () => getRideWithAddresses(rideId!),
    enabled: !!rideId,
    staleTime: TIMEOUTS.CACHE_STALE_TIME_MEDIUM,
  });
  type RideWithAddresses = {
    status?: string | null;
    pickup_address?: { latitude?: number | null; longitude?: number | null; street?: string | null } | null;
    dropoff_address?: { latitude?: number | null; longitude?: number | null; street?: string | null } | null;
    pickup_location?: { name?: string | null } | null;
    dropoff_location?: { name?: string | null } | null;
    origin?: string | null;
    destination?: string | null;
    estimated_fare?: number | null;
    final_price?: number | null;
    suggested_price?: number | null;
  };
  const rideData = ride as RideWithAddresses | null | undefined;
  const rideNotFound = !rideLoadError && (!rideId || (!rideLoading && ride === null));
  const snapshotRideStatus = String(rideData?.status ?? "");
  const rideStatus = liveRideStatus ?? snapshotRideStatus;

  const handleSearchStatusChange = useCallback((status: RideSearchStatus) => {
    if (status.rideState) {
      setLiveRideStatus(status.rideState);
    }

    if (
      status.status === 'driver_accepted' ||
      status.status === 'in_progress' ||
      status.status === 'completed' ||
      status.status === 'expired' ||
      status.status === 'cancelled' ||
      status.status === 'failed'
    ) {
      navigate(mobilityRoutes.passageiro.home, { replace: true });
    }
  }, [navigate]);

  const handleCancel = async () => {
    if (!rideId) return false;
    const ok = await cancelRide(rideId);
    if (ok) {
      navigate(mobilityRoutes.passageiro.home, { replace: true });
    }
    return ok;
  };

  const r = rideData;
  const originLat = r?.pickup_address?.latitude;
  const originLng = r?.pickup_address?.longitude;
  const destinationLat = r?.dropoff_address?.latitude;
  const destinationLng = r?.dropoff_address?.longitude;

  const originText =
    r?.pickup_address?.street ||
    r?.pickup_location?.name ||
    BUSCANDO_MOTORISTA_PAGE_LABELS.ROUTE_ORIGIN_DEFAULT;
  const destinationText =
    r?.dropoff_address?.street ||
    r?.dropoff_location?.name ||
    BUSCANDO_MOTORISTA_PAGE_LABELS.ROUTE_DESTINATION_DEFAULT;
  const reduceMotion = useReducedMotion();

  return (
    <MobilityScope
      service="carro"
      className="fixed inset-0 bg-background flex flex-col md:flex-row overflow-hidden"
    >
      <div className="absolute top-4 left-4 z-30 safe-top">
        <button
          onClick={() => navigate(mobilityRoutes.passageiro.home, { replace: true })}
          className="w-10 h-10 rounded-full bg-card/90 backdrop-blur-sm border border-border flex items-center justify-center shadow-lg active:scale-95 transition-transform"
          aria-label={BUSCANDO_MOTORISTA_PAGE_LABELS.ARIA_BACK_BUTTON}
        >
          <ArrowLeft className="h-5 w-5 text-foreground" />
        </button>
      </div>

      <div className="relative h-[55vh] md:h-full md:flex-1 flex-shrink-0">
        <RouteMap
          originLat={originLat}
          originLng={originLng}
          destinationLat={destinationLat}
          destinationLng={destinationLng}
        />

        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="relative flex items-center justify-center">
            {[1, 2, 3].map((i) => (
              <motion.div
                key={i}
                className="absolute rounded-full border-2 border-primary/50"
                initial={{ width: 56, height: 56, opacity: 0.7 }}
                animate={
                  reduceMotion
                    ? { width: 56 + i * 48, height: 56 + i * 48, opacity: 0.25 }
                    : { width: 56 + i * 48, height: 56 + i * 48, opacity: 0 }
                }
                transition={
                  reduceMotion
                    ? { duration: MOTION_DURATION_S.instant }
                    : {
                        duration: 2,
                        repeat: Infinity,
                        delay: i * 0.5,
                        ease: "easeOut",
                      }
                }
              />
            ))}
            <div className="w-14 h-14 rounded-full bg-primary flex items-center justify-center shadow-xl shadow-primary/40 z-10">
              <Car className="h-7 w-7 text-primary-foreground" />
            </div>
          </div>
        </div>

        <div className="absolute bottom-3 right-3 flex flex-col gap-1.5 md:hidden">
          <div className="flex items-center gap-1.5 bg-card/90 backdrop-blur-sm rounded-lg px-2 py-1 text-[0.6rem] font-medium text-foreground shadow">
            <div
              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
              style={{ backgroundColor: MOBILITY_MAP_VISUALS.markers.origin.color }}
            />
            {BUSCANDO_MOTORISTA_PAGE_LABELS.LEGEND_ORIGIN}
          </div>
          <div className="flex items-center gap-1.5 bg-card/90 backdrop-blur-sm rounded-lg px-2 py-1 text-[0.6rem] font-medium text-foreground shadow">
            <div
              className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
              style={{ backgroundColor: MOBILITY_MAP_VISUALS.markers.destination.color }}
            />
            {BUSCANDO_MOTORISTA_PAGE_LABELS.LEGEND_DESTINATION}
          </div>
        </div>
      </div>

      <motion.div
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: MOTION_EXPRESSIVE_DURATION_S.compact, ease: "easeOut" }}
        className={[
          "bg-card z-10 flex flex-col",
          "rounded-t-3xl px-5 pt-5 pb-6",
          "shadow-[0_-8px_32px_rgba(0,0,0,0.12)]",
          "md:rounded-none md:border-l md:border-border md:w-[380px] md:overflow-y-auto md:shadow-none md:pt-16",
        ].join(" ")}
      >
        <div className="w-10 h-1 rounded-full bg-border mx-auto mb-5 md:hidden" />

        <div className="hidden md:flex items-center gap-3 mb-6">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <div
              className="w-3 h-3 rounded-full"
              style={{ backgroundColor: MOBILITY_MAP_VISUALS.markers.origin.color }}
            />
            {BUSCANDO_MOTORISTA_PAGE_LABELS.LEGEND_ORIGIN}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <div
              className="w-3 h-3 rounded-sm"
              style={{ backgroundColor: MOBILITY_MAP_VISUALS.markers.destination.color }}
            />
            {BUSCANDO_MOTORISTA_PAGE_LABELS.LEGEND_DESTINATION}
          </div>
        </div>

        {rideLoadError || rideNotFound ? (
          <div role="alert" className="flex flex-col gap-3 py-4">
            <p className="text-base font-semibold text-foreground">
              {rideLoadError
                ? BUSCANDO_MOTORISTA_PAGE_LABELS.LOAD_ERROR_TITLE
                : BUSCANDO_MOTORISTA_PAGE_LABELS.NOT_FOUND_TITLE}
            </p>
            <p className="text-sm text-muted-foreground">
              {rideLoadError
                ? BUSCANDO_MOTORISTA_PAGE_LABELS.LOAD_ERROR_SUBTITLE
                : BUSCANDO_MOTORISTA_PAGE_LABELS.NOT_FOUND_SUBTITLE}
            </p>
            {rideLoadError && (
              <Button
                className="w-full rounded-2xl h-12 font-semibold"
                onClick={() => void refetchRide()}
              >
                {BUSCANDO_MOTORISTA_PAGE_LABELS.BUTTON_RETRY}
              </Button>
            )}
            <Button
              variant="outline"
              className="w-full rounded-2xl h-12 font-semibold"
              onClick={() => navigate(mobilityRoutes.passageiro.home, { replace: true })}
            >
              {BUSCANDO_MOTORISTA_PAGE_LABELS.BUTTON_BACK}
            </Button>
          </div>
        ) : (
          <>
            <RideRibbon status={rideStatus} kind="corrida" className="mb-5" />
            {rideId && (
              <div className="mb-4">
                <PassengerSearchStatus
                  rideId={rideId}
                  onStatusChange={handleSearchStatusChange}
                />
              </div>
            )}

            <SearchPanel
              originText={originText}
              destinationText={destinationText}
              suggestedPrice={r?.suggested_price}
              onCancel={() => setShowCancelDialog(true)}
            />
          </>
        )}
      </motion.div>

      <CancelRideConfirmDialog
        open={showCancelDialog}
        onOpenChange={setShowCancelDialog}
        onConfirm={handleCancel}
        rideStatus={rideStatus}
        isDriver={false}
      />
    </MobilityScope>
  );
}
