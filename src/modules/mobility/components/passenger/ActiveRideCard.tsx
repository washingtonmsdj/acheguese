import { useState } from "react";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { ChevronDown, ChevronUp, XCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { RIDE_MODE } from "@/core/mobility/constants";
import { getPassengerRideViewAvailability } from "@/core/mobility/core/PassengerRideViewPolicy";
import type { RideRequest } from "@/core/mobility/types";
import { useAppUrls } from "@/core/routing/hooks/useAppUrls";
import { Button } from "@/shared/components/ui/button";
import { MobilityScope, RideRibbon } from "../identity";
import { RideTrackingMap } from "@/core/mobility/components/RideTrackingMap";
import { StatusTimeline } from "../StatusTimeline";
import { OperationalPinCard } from "./OperationalPinCard";
import { DriverInfo } from "./ride-card/DriverInfo";
import { RideCardHeader } from "./ride-card/RideCardHeader";
import { RideInfo } from "./ride-card/RideInfo";
import { RideRoute } from "./ride-card/RideRoute";

interface ActiveRideCardProps {
  ride: RideRequest;
  onCancel: (id: string) => void;
  onContact?: () => void;
}

// Texto/identidade só contam provados: só-espaços é ausência declarada,
// nunca um id/nome em branco exibido ou enviado a um serviço/ação.
function provenText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function ActiveRideCard({
  ride,
  onCancel,
  onContact,
}: ActiveRideCardProps) {
  const navigate = useNavigate();
  const appUrls = useAppUrls();
  // Tipo fail-closed: ride_mode e o SSOT (motoboy=entrega, ride=viagem) e
  // vence o alias `type` divergente; o alias so classifica quando ride_mode
  // esta ausente. Modo ausente/fora do contrato = desconhecido (null) —
  // nunca "Viagem" inventada para uma solicitacao que pode ser entrega.
  const rideKind: "entrega" | "viagem" | null =
    ride.ride_mode === RIDE_MODE.MOTOBOY ||
    (ride.ride_mode == null &&
      (ride.type === "entrega" || ride.type === "delivery"))
      ? "entrega"
      : ride.ride_mode === RIDE_MODE.RIDE ||
          (ride.ride_mode == null &&
            (ride.type === "viagem" || ride.type === "ride"))
        ? "viagem"
        : null;
  const viewPolicy = getPassengerRideViewAvailability(ride.status);
  const rideId = provenText(ride.id);
  const rideKey = rideId ?? "";
  // Id do motorista só-espaços não bloqueia o fallback provado nem monta
  // mapa com identidade em branco.
  const driverProfileId =
    provenText(ride.driver?.id) ?? provenText(ride.driver_profile_id);

  // Estado de expansão amarrado à corrida: trocar de corrida fecha timeline
  // e mapa (localização do novo motorista nunca abre sem ação do passageiro)
  // e voltar à anterior não ressuscita o que estava aberto.
  const [expanded, setExpanded] = useState<{
    rideKey: string;
    timeline: boolean;
    map: boolean;
  } | null>(null);
  const [lastRideKey, setLastRideKey] = useState(rideKey);
  if (lastRideKey !== rideKey) {
    setLastRideKey(rideKey);
    setExpanded(null);
  }
  const showTimeline = Boolean(
    expanded?.rideKey === rideKey && expanded.timeline,
  );
  const showMap = Boolean(expanded?.rideKey === rideKey && expanded.map);
  const toggleTimeline = () =>
    setExpanded((current) => ({
      rideKey,
      timeline: !(current?.rideKey === rideKey && current.timeline),
      map: current?.rideKey === rideKey ? current.map : false,
    }));
  const toggleMap = () =>
    setExpanded((current) => ({
      rideKey,
      timeline: current?.rideKey === rideKey ? current.timeline : false,
      map: !(current?.rideKey === rideKey && current.map),
    }));

  const shouldShowMapOption = Boolean(
    rideId && driverProfileId && viewPolicy.showLiveMap,
  );
  const showDriverInfo = Boolean(ride.driver && viewPolicy.showDriverInfo);
  // Sem id provado não há ação sobre a corrida: cancelar/PIN/mapa somem.
  const canCancel = viewPolicy.canCancel && rideId !== null;
  const timelineId = rideId ? `ride-timeline-${rideId}` : undefined;

  const handleContact = () => {
    navigate(appUrls.messages);
    onContact?.();
  };

  return (
    <MobilityScope
      service={rideKind === "entrega" ? "entrega" : "carro"}
      className="rounded-2xl border border-border bg-card p-5"
    >
      <RideCardHeader status={ride.status} rideKind={rideKind} />

      <RideRibbon
        status={ride.status}
        kind={rideKind === "entrega" ? "entrega" : "corrida"}
        className="mb-5"
      />

      <Button
        type="button"
        variant="ghost"
        aria-expanded={showTimeline}
        aria-controls={timelineId}
        onClick={toggleTimeline}
        className="mb-4 h-auto w-full justify-between rounded-xl bg-muted/40 px-3 py-2 text-xs text-muted-foreground hover:bg-muted/70 hover:text-foreground"
      >
        <span>
          {rideKind === "entrega"
            ? "Ver progresso da entrega"
            : rideKind === "viagem"
              ? "Ver progresso da viagem"
              : "Ver progresso da solicitação"}
        </span>
        {showTimeline ? (
          <ChevronUp className="h-4 w-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        )}
      </Button>

      {showTimeline ? (
        <div
          id={timelineId}
          className="mb-4 rounded-xl border border-border bg-muted/30 p-4"
        >
          <StatusTimeline ride={ride} />
        </div>
      ) : null}

      <RideRoute origin={ride.origin} destination={ride.destination} />

      <RideInfo
        departureTime={ride.departure_time}
        price={parseFareMoney(ride.final_price) ?? parseFareMoney(ride.suggested_price)}
        paymentMethod={ride.payment_method}
        observation={ride.observation}
      />

      {rideId ? (
        <OperationalPinCard rideId={rideId} rideStatus={ride.status} />
      ) : null}

      {showDriverInfo && ride.driver ? (
        <DriverInfo
          driver={{
            name: provenText(ride.driver.name) ?? "Motorista",
            vehicle_model: provenText(ride.driver.vehicle_model) ?? "Veículo",
            vehicle_plate: provenText(ride.driver.vehicle_plate) ?? "N/A",
            avatar_url: provenText(ride.driver.profile?.avatar_url),
            rating: ride.driver.rating ?? null,
            phone: provenText(ride.driver.phone),
          }}
          ride={ride}
          shouldShowMapOption={shouldShowMapOption}
          showMap={showMap}
          onContact={handleContact}
          onToggleMap={toggleMap}
        />
      ) : null}

      {showMap && shouldShowMapOption && driverProfileId && rideId ? (
        <div className="mb-4 h-80 overflow-hidden rounded-xl border border-border">
          <RideTrackingMap
            driverProfileId={driverProfileId}
            rideId={rideId}
            originLat={ride.origin_lat}
            originLon={ride.origin_lng}
            destinationLat={ride.destination_lat}
            destinationLon={ride.destination_lng}
            showETA
          />
        </div>
      ) : null}

      {canCancel ? (
        <Button
          type="button"
          onClick={() => rideId && onCancel(rideId)}
          variant="outline"
          className="h-9 w-full rounded-xl border-destructive/30 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <XCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {rideKind === "entrega"
            ? "Cancelar entrega"
            : rideKind === "viagem"
              ? "Cancelar corrida"
              : "Cancelar solicitação"}
        </Button>
      ) : null}
    </MobilityScope>
  );
}
