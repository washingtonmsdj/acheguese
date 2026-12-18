/**
 * Public ride tracking.
 *
 * The bearer token belongs to the Safety bounded context. The page consumes
 * only the privacy-limited projection exposed by SafetyService; it never reads
 * ride_requests or ride_shares directly.
 */

import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  MapPin,
  Clock,
  Car,
  AlertTriangle,
  Navigation,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import {
  isCancelledRideStatus,
  isClosedRideStatus,
  isDriverOwnedOpenRideStatus,
  isPreAcceptRideStatus,
} from "@/core/mobility/core/RideLifecycleStatus";
import { RIDE_STATE } from "@/core/mobility/core/RideStateMachine";
import { getRideStatusLabel } from "@/core/mobility/services/mobility.helpers";
import { useSharedRideData } from "@/core/safety/hooks/useRideShare";
import {
  assessSharedRideLocationFreshness,
  formatSharedRideLocationAge,
} from "@/core/safety/config/rideSharePolicy";
import { MobilityOperationalSeo } from "@/modules/mobility/components/MobilityOperationalSeo";
import { incrementRideViewCount } from "@/core/mobility/services/mobility.mutations";

function getPublicStatusLabel(status: string): string {
  if (status === RIDE_STATE.DRIVER_ASSIGNED) {
    return "Motorista encontrado · aguardando confirmação";
  }
  return getRideStatusLabel(status);
}

function getPublicStatusColor(status: string): string {
  if (isCancelledRideStatus(status)) {
    return "bg-red-500/20 text-red-400 border-red-500/30";
  }
  if (isClosedRideStatus(status)) {
    return "bg-gray-500/20 text-gray-400 border-gray-500/30";
  }
  if (isDriverOwnedOpenRideStatus(status)) {
    return "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
  }
  if (isPreAcceptRideStatus(status)) {
    return status === RIDE_STATE.DRIVER_ASSIGNED
      ? "bg-blue-500/20 text-blue-400 border-blue-500/30"
      : "bg-yellow-500/20 text-yellow-400 border-yellow-500/30";
  }
  return "bg-muted text-muted-foreground border-border";
}

export default function TrackRidePage() {
  const { token } = useParams<{ token: string }>();
  const countedRideId = useRef<string | null>(null);
  const {
    data,
    dataUpdatedAt,
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useSharedRideData(token);
  // Re-render periodically so a location that stops updating ages visibly
  // instead of keeping a frozen "live" presentation.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!data?.rideId || countedRideId.current === data.rideId) {
      return;
    }

    countedRideId.current = data.rideId;
    void incrementRideViewCount(data.rideId);
  }, [data?.rideId]);

  const handleManualRefresh = async () => {
    // refetch() resolves with the query result even on failure; success is
    // only claimed when a fresh reading actually arrived.
    const result = await refetch();
    if (result.error || !result.data) {
      toast.error("Não foi possível atualizar o rastreamento. Tente novamente.");
      return;
    }
    toast.success("Rastreamento atualizado");
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <MobilityOperationalSeo />
        <div className="text-center space-y-4 p-8">
          <div className="relative">
            <div className="w-20 h-20 border-4 border-primary/20 border-t-primary rounded-full animate-spin mx-auto" />
            <Navigation className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-8 w-8 text-primary" />
          </div>
          <div>
            <p className="text-lg font-semibold text-foreground">
              Carregando rastreamento
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              Buscando informacoes da corrida...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (queryError && !data) {
    // A failed read is not proof the link is invalid/expired/revoked.
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <MobilityOperationalSeo />
        <div className="max-w-md w-full text-center space-y-4">
          <div className="w-20 h-20 rounded-full bg-amber-500/20 border-4 border-amber-500/40 flex items-center justify-center mx-auto">
            <AlertTriangle className="h-10 w-10 text-amber-400" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">
            Não foi possível carregar
          </h1>
          <p className="text-muted-foreground">
            A leitura do rastreamento falhou. Isso não significa que o link
            tenha expirado ou sido revogado.
          </p>
          <Button onClick={handleManualRefresh} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />
            Tentar novamente
          </Button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <MobilityOperationalSeo />
        <div className="max-w-md w-full text-center space-y-4">
          <div className="w-20 h-20 rounded-full bg-red-500/20 border-4 border-red-500/40 flex items-center justify-center mx-auto">
            <AlertTriangle className="h-10 w-10 text-red-400" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">Link invalido</h1>
          <p className="text-muted-foreground">
            Este link nao existe, expirou ou foi revogado.
          </p>
        </div>
      </div>
    );
  }

  const isActiveTracking = isDriverOwnedOpenRideStatus(data.status);
  const locationFreshness = assessSharedRideLocationFreshness(
    data.currentLocation?.timestamp,
    nowMs,
  );
  // "Live" is only claimed with a fresh location and a healthy read; a
  // failed refresh keeps the last reading, labelled as not current.
  const isLive =
    isActiveTracking && !queryError && locationFreshness.state === "fresh";
  const hasDriver =
    isActiveTracking && Boolean(data.driverName || data.vehicleModel || data.vehiclePlate);

  return (
    <div className="min-h-screen bg-background">
      <MobilityOperationalSeo />
      <div className="bg-card border-b border-border">
        <div className="max-w-2xl mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center">
                <Navigation className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">
                  Rastreamento de Corrida
                </h1>
                <p className="text-sm text-muted-foreground">
                  Acompanhe o estado compartilhado da corrida
                </p>
              </div>
            </div>
            <Button
              onClick={handleManualRefresh}
              disabled={isFetching}
              variant="outline"
              size="icon"
              className="h-10 w-10"
            >
              <RefreshCw className={`h-5 w-5 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <div
          className={`p-4 rounded-2xl border ${getPublicStatusColor(data.status)}`}
        >
          <div className="flex items-center gap-3">
            <div className="w-3 h-3 rounded-full bg-current animate-pulse" />
            <div>
              <p className="text-sm font-semibold">Status da Viagem</p>
              <p className="text-lg font-bold">
                {getPublicStatusLabel(data.status)}
              </p>
            </div>
          </div>
        </div>

        {queryError && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4">
            <p className="text-sm font-semibold text-amber-300">
              Não foi possível atualizar agora. Mostrando a última leitura
              {dataUpdatedAt
                ? ` de ${new Date(dataUpdatedAt).toLocaleTimeString("pt-BR")}`
                : ""}
              ; ela pode não ser a posição atual.
            </p>
          </div>
        )}

        {hasDriver && (
          <div className="bg-card border border-border rounded-2xl p-4">
            <div className="flex items-center gap-3 mb-3">
              <Car className="h-5 w-5 text-muted-foreground" />
              <h2 className="font-semibold text-foreground">Motorista</h2>
            </div>
            <div className="space-y-2">
              {data.driverName && (
                <p className="text-foreground font-medium">{data.driverName}</p>
              )}
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                {data.vehicleModel && <span>{data.vehicleModel}</span>}
                {data.vehiclePlate && (
                  <span className="font-mono">{data.vehiclePlate}</span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="bg-card border border-border rounded-2xl p-4">
          <div className="flex items-center gap-3 mb-4">
            <MapPin className="h-5 w-5 text-muted-foreground" />
            <h2 className="font-semibold text-foreground">Rota</h2>
          </div>
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-3 h-3 rounded-full bg-emerald-400 mt-1.5 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-xs text-muted-foreground">Origem</p>
                <p className="text-sm font-medium text-foreground">{data.origin}</p>
              </div>
            </div>
            <div className="ml-1.5 border-l-2 border-dashed border-border h-6" />
            <div className="flex items-start gap-3">
              <div className="w-3 h-3 rounded-full bg-red-400 mt-1.5 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-xs text-muted-foreground">Destino</p>
                <p className="text-sm font-medium text-foreground">{data.destination}</p>
              </div>
            </div>
          </div>
        </div>

        {data.currentLocation && isActiveTracking && (
          <div className="bg-card border border-border rounded-2xl p-4">
            <div className="flex items-center gap-3 mb-3">
              <Clock className="h-5 w-5 text-muted-foreground" />
              <h2 className="font-semibold text-foreground">Ultima localizacao</h2>
            </div>
            <p className="text-sm text-foreground font-medium">
              {data.currentLocation.latitude.toFixed(5)},{" "}
              {data.currentLocation.longitude.toFixed(5)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {locationFreshness.state === "unknown"
                ? "Horário da localização não confirmado; trate como última posição conhecida, não como posição atual."
                : `Atualizada ${formatSharedRideLocationAge(locationFreshness.ageMs)} (${new Date(data.currentLocation.timestamp).toLocaleString("pt-BR")})${locationFreshness.state === "stale" ? " — localização desatualizada, não é a posição atual." : ""}`}
            </p>
          </div>
        )}

        {isLive && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse" />
              <p className="text-sm font-semibold text-emerald-400">
                Rastreamento ao vivo / Atualizacoes em tempo real
              </p>
            </div>
          </div>
        )}

        {isActiveTracking && !isLive && !queryError && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4">
            <p className="text-sm font-semibold text-amber-300">
              {data.currentLocation
                ? "Sem localização recente do motorista: a posição exibida é a última conhecida, não o rastreamento ao vivo."
                : "Ainda sem localização recente do motorista; o rastreamento ao vivo não está disponível neste momento."}
            </p>
          </div>
        )}

        {isPreAcceptRideStatus(data.status) && (
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-2xl p-4">
            <p className="text-sm text-blue-300">
              A localização e os dados operacionais do motorista só são compartilhados após a confirmação do motorista.
            </p>
          </div>
        )}

        <div className="text-center pt-4 pb-8">
          <p className="text-xs text-muted-foreground">
            Este link e privado e expira ou pode ser revogado automaticamente.
          </p>
        </div>
      </div>
    </div>
  );
}
