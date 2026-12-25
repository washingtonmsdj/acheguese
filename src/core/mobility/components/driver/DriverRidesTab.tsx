import React from "react";
import { MapPin } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { CanonicalDriverRidesList as DriverRidesList } from "./CanonicalDriverRidesList";
import type { MobilityRide } from "@/core/mobility/types/ride";

type OfferModeFilter = "all" | "ride" | "motoboy";

interface DriverRidesTabProps {
  isDriverOnline: boolean;
  isTracking: boolean;
  gpsError: string | null;
  currentDriverId: string | null;
  acceptedRides: MobilityRide[];
  availableRides: MobilityRide[];
  loading: boolean;
  isSuspended?: boolean;
  canAcceptRideOffers: boolean;
  canAcceptDeliveryOffers: boolean;
  offerModeFilter: OfferModeFilter;
  onOfferModeFilterChange: (mode: OfferModeFilter) => void;
  onToggleOnline: () => void;
  onAcceptRide: (rideId: string) => void;
  onStartPickupRoute: (rideId: string) => Promise<boolean> | boolean | void;
  onConfirmBoarding: (
    rideId: string,
    pin?: string,
  ) => Promise<boolean> | boolean | void;
  onStartRide: (rideId: string) => void;
  onCompleteRide: (rideId: string, ride?: MobilityRide) => void;
  onCancelRide: (rideId: string) => void;
}

export function DriverRidesTab({
  isDriverOnline,
  gpsError,
  currentDriverId,
  acceptedRides,
  availableRides,
  loading,
  isSuspended = false,
  canAcceptRideOffers,
  canAcceptDeliveryOffers,
  offerModeFilter,
  onOfferModeFilterChange,
  onToggleOnline,
  onAcceptRide,
  onStartPickupRoute,
  onConfirmBoarding,
  onStartRide,
  onCompleteRide,
  onCancelRide,
}: DriverRidesTabProps) {
  const acceptedPassengerRides = acceptedRides.filter(
    (ride) => !(ride.ride_mode === "motoboy" || ride.type === "entrega"),
  );
  // Aceite de oferta nova exige presença online provada e perfil provado
  // (mesma regra da MotoboyPage); corrida já aceita segue acionável offline.
  const onlineProved = isDriverOnline === true;
  const profileProved =
    typeof currentDriverId === "string" && currentDriverId.trim().length > 0;
  const canAccept = onlineProved && profileProved;
  const gpsMessage =
    typeof gpsError === "string" && gpsError.trim().length > 0
      ? gpsError.trim()
      : null;

  return (
    <div className="space-y-1.5">
      {acceptedPassengerRides.length > 0 && (
        <div>
          <h3 className="mb-1 flex items-center gap-1.5 text-xs font-bold text-foreground">
            <div className="h-2 w-2 animate-pulse rounded-full bg-success" />
            Corridas Ativas ({acceptedPassengerRides.length})
          </h3>
          <DriverRidesList
            rides={acceptedPassengerRides}
            type="accepted"
            onStartPickupRoute={onStartPickupRoute}
            onConfirmBoarding={onConfirmBoarding}
            onStart={onStartRide}
            onComplete={onCompleteRide}
            onCancel={onCancelRide}
            loading={false}
          />
        </div>
      )}

      <div>
        <h3 className="mb-1 flex items-center gap-1.5 text-xs font-bold text-foreground">
          <MapPin className="h-3.5 w-3.5 text-primary" />
          Pedidos Disponiveis ({availableRides.length})
        </h3>
        {gpsMessage && (
          <p role="alert" className="mb-2 text-xs text-destructive">
            {gpsMessage}
          </p>
        )}
        {!canAccept && (
          <div
            role="alert"
            className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          >
            <span>
              {!profileProved
                ? "Perfil de motorista não comprovado — aceite indisponível."
                : "Você está offline — fique online para aceitar pedidos."}
            </span>
            {profileProved && (
              <Button size="sm" variant="outline" onClick={onToggleOnline}>
                Ficar online
              </Button>
            )}
          </div>
        )}
        {canAcceptRideOffers && canAcceptDeliveryOffers && (
          <div className="mb-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={offerModeFilter === "all" ? "default" : "outline"}
              onClick={() => onOfferModeFilterChange("all")}
            >
              Todos
            </Button>
            <Button
              size="sm"
              variant={offerModeFilter === "ride" ? "default" : "outline"}
              onClick={() => onOfferModeFilterChange("ride")}
            >
              Corridas
            </Button>
            <Button
              size="sm"
              variant={offerModeFilter === "motoboy" ? "default" : "outline"}
              onClick={() => onOfferModeFilterChange("motoboy")}
            >
              Entregas
            </Button>
          </div>
        )}
        <DriverRidesList
          rides={availableRides}
          type="available"
          onAccept={canAccept ? onAcceptRide : undefined}
          loading={loading}
          isSuspended={isSuspended}
        />
      </div>
    </div>
  );
}
