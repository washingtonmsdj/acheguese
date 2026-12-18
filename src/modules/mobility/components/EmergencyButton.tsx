import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Phone,
  Share2,
  Shield,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import type { RideRequest } from "@/core/mobility/types";
import {
  assessSosLocation,
  buildSosOutcomeMessage,
  useEmergencyAlerts,
  type SosLocationCandidate,
} from "@/core/safety";
import { useSessionContext } from "@/core/session";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { GeolocationService } from "@/shared/services/GeolocationService";
import { cn } from "@/shared/utils/cn";
import { logger } from "@/shared/utils/logger";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

type EmergencyRide = RideRequest & {
  driver?: {
    id?: string | null;
    name?: string | null;
    vehicle_plate?: string | null;
    vehicle_model?: string | null;
    is_verified?: boolean | null;
  } | null;
};

interface EmergencyButtonProps {
  ride?: EmergencyRide;
  className?: string;
  variant?: "full" | "compact";
}

export function EmergencyButton({
  ride,
  className,
  variant = "full",
}: EmergencyButtonProps) {
  const { activeProfile } = useSessionContext();
  const { createAlert } = useEmergencyAlerts();
  const [isOpen, setIsOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [locationPreview, setLocationPreview] = useState<string | null>(null);

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (open) {
      // Prévia honesta: o que existe agora é, no máximo, última
      // posição conhecida com fonte+idade — nunca "sua localização".
      const cached = GeolocationService.getCachedLocation();
      setLocationPreview(
        cached
          ? assessSosLocation({
              latitude: cached.coords.latitude,
              longitude: cached.coords.longitude,
              accuracy: cached.coords.accuracy,
              source: cached.source,
              capturedAtMs: cached.coords.timestamp,
            }).label
          : "Sem posição conhecida no aparelho",
      );
    } else {
      setRegistered(false);
      setLocationPreview(null);
    }
  };

  const handleTrigger = async () => {
    if (!activeProfile?.id) {
      toast.error("Usuário não autenticado");
      return;
    }
    if (registered) return;

    setSending(true);

    try {
      // SOS busca GPS fresco: sem cache (até 15 min) e sem fallback
      // de IP fingindo posição atual. Se o GPS falhar, a última
      // posição conhecida segue rotulada com fonte+idade.
      let candidate: SosLocationCandidate | null = null;
      try {
        const geoResult = await GeolocationService.getCurrentLocation({
          useCache: false,
          allowIpFallback: false,
        });
        candidate = {
          latitude: geoResult.coords.latitude,
          longitude: geoResult.coords.longitude,
          accuracy: geoResult.coords.accuracy,
          source: geoResult.source,
          capturedAtMs: geoResult.coords.timestamp,
        };
      } catch (gpsError) {
        logger.warn("GPS fresco indisponível para o SOS:", gpsError);
        const cached = GeolocationService.getCachedLocation();
        if (cached) {
          candidate = {
            latitude: cached.coords.latitude,
            longitude: cached.coords.longitude,
            accuracy: cached.coords.accuracy,
            source: cached.source,
            capturedAtMs: cached.coords.timestamp,
          };
        }
      }

      const assessment = assessSosLocation(candidate);

      const result = await createAlert({
        profileId: activeProfile.id,
        rideId: ride?.id,
        alertType: "sos",
        location: candidate
          ? {
              latitude: candidate.latitude,
              longitude: candidate.longitude,
              accuracy: candidate.accuracy,
              source: candidate.source,
              capturedAt:
                candidate.capturedAtMs != null
                  ? new Date(candidate.capturedAtMs).toISOString()
                  : undefined,
            }
          : null,
        metadata: {
          driverProfileId: ride?.driver?.id,
          driverName: ride?.driver?.name,
          vehiclePlate: ride?.driver?.vehicle_plate,
          origin: ride?.origin,
          destination: ride?.destination,
          timestamp: new Date().toISOString(),
        },
        description:
          `Alerta SOS acionado${ride ? ` durante corrida ${ride.id}` : ""}. ` +
          `${assessment.label}.`,
      });

      if (!result.success) {
        logger.error("Erro ao salvar alerta:", result.error);
        toast.error(getFriendlyErrorMessage(result.error, "Erro ao enviar alerta"));
        return;
      }

      // Registrar ≠ notificar: zero contatos/falha/erro viram aviso
      // explícito, nunca o mesmo sucesso de contato notificado.
      setRegistered(true);
      const message = buildSosOutcomeMessage({
        delivery: result.delivery,
        locationLabel: assessment.label,
      });
      if (message.tone === "success") {
        handleOpenChange(false);
        toast.success(message.title, { description: message.description });
      } else {
        // Mantém o diálogo aberto (compartilhar/fechar) e bloqueia
        // re-disparo duplicado do mesmo alerta.
        toast.warning(message.title, {
          description: message.description,
          duration: 12_000,
        });
      }
    } catch (error) {
      logger.error("Erro ao acionar emergência:", error);
      toast.error("Erro ao enviar alerta. Tente novamente.");
    } finally {
      setSending(false);
    }
  };

  const handleShareRide = async () => {
    const text = ride
      ? `Estou em uma viagem com ${ride.driver?.name || "motorista"}\n` +
        `Placa: ${ride.driver?.vehicle_plate || "N/A"}\n` +
        `De: ${ride.origin}\n` +
        `Para: ${ride.destination}`
      : "Estou em uma viagem agora";

    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }

      await navigator.clipboard.writeText(text);
      toast.success("Dados da viagem copiados");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      logger.warn("Não foi possível compartilhar os dados da viagem:", error);
      toast.error("Não foi possível compartilhar os dados da viagem.");
    }
  };

  if (variant === "compact") {
    return (
      <>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => handleOpenChange(true)}
          className={cn(
            "h-8 border-destructive/30 bg-destructive/10 text-xs font-semibold text-destructive hover:bg-destructive/15 hover:text-destructive",
            className,
          )}
        >
          <AlertTriangle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          SOS
        </Button>
        <EmergencyDialog
          open={isOpen}
          onOpenChange={handleOpenChange}
          locationPreview={locationPreview}
          registered={registered}
          ride={ride}
          onTrigger={handleTrigger}
          onShare={handleShareRide}
          sending={sending}
        />
      </>
    );
  }

  return (
    <>
      <div
        className={cn(
          "rounded-2xl border border-destructive/20 bg-destructive/5 p-4",
          className,
        )}
      >
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10">
            <Shield className="h-5 w-5 text-destructive" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-bold text-foreground">Segurança da viagem</h3>
            <p className="text-[0.65rem] text-muted-foreground">
              Alerta e compartilhamento de dados da corrida
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => void handleShareRide()}
          className="mb-3 h-auto w-full justify-start rounded-xl p-2.5 text-left"
        >
          <Share2 className="mr-2 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
          <span>
            <span className="block text-xs font-semibold text-foreground">
              Compartilhar dados
            </span>
            <span className="block text-[0.6rem] font-normal text-muted-foreground">
              Enviar motorista, placa e trajeto disponíveis
            </span>
          </span>
        </Button>

        {ride ? (
          <div className="mb-3 rounded-xl border border-border bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-2">
              <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">
                  {ride.driver?.name || "Motorista"}
                </p>
                <p className="truncate text-[0.6rem] text-muted-foreground">
                  {[ride.driver?.vehicle_model, ride.driver?.vehicle_plate]
                    .filter(Boolean)
                    .join(" · ") || "Dados do veículo indisponíveis"}
                  {ride.driver?.is_verified ? " · Verificado" : ""}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <Button
          type="button"
          variant="destructive"
          onClick={() => handleOpenChange(true)}
          className="w-full font-bold"
        >
          <AlertTriangle className="mr-2 h-4 w-4" aria-hidden="true" />
          Acionar emergência
        </Button>
      </div>

      <EmergencyDialog
        open={isOpen}
        onOpenChange={handleOpenChange}
        locationPreview={locationPreview}
        registered={registered}
        ride={ride}
        onTrigger={handleTrigger}
        onShare={handleShareRide}
        sending={sending}
      />
    </>
  );
}

interface EmergencyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ride?: EmergencyRide;
  onTrigger: () => Promise<void>;
  onShare: () => Promise<void>;
  sending?: boolean;
  /** Fonte+idade da última posição conhecida, exibidas antes do envio. */
  locationPreview?: string | null;
  /** Alerta já registrado nesta abertura: sem re-disparo duplicado. */
  registered?: boolean;
}

function EmergencyDialog({
  open,
  onOpenChange,
  ride,
  onTrigger,
  onShare,
  sending = false,
  locationPreview = null,
  registered = false,
}: EmergencyDialogProps) {
  const handleOpenChange = (nextOpen: boolean) => {
    if (sending) return;
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-sm border-destructive/30">
        <DialogTitle className="text-center text-xl font-bold text-destructive">
          Emergência
        </DialogTitle>
        <DialogDescription className="text-center text-sm">
          Ao confirmar, buscaremos seu GPS atual: só posição GPS fresca é
          enviada como atual; posição antiga ou aproximada é registrada
          rotulada com fonte e idade, nunca como atual. Se houver contatos
          de emergência configurados, tentaremos notificá-los e você verá
          o resultado real — sem contatos, ninguém é avisado por este alerta.
        </DialogDescription>

        {locationPreview ? (
          <p className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-center text-xs text-muted-foreground">
            {locationPreview}
          </p>
        ) : null}

        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-20 w-20 animate-pulse items-center justify-center rounded-full border-4 border-destructive/30 bg-destructive/10">
            <AlertTriangle className="h-10 w-10 text-destructive" aria-hidden="true" />
          </div>

          {ride ? (
            <div className="space-y-1 rounded-xl border border-border bg-muted/30 p-3 text-left">
              <p className="text-xs font-semibold text-muted-foreground">
                Dados da corrida
              </p>
              <p className="text-xs text-foreground">
                Motorista: {ride.driver?.name || "N/A"}
              </p>
              <p className="text-xs text-foreground">
                Placa: {ride.driver?.vehicle_plate || "N/A"}
              </p>
              <p className="text-xs text-foreground">
                Destino: {ride.destination || "N/A"}
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            <Button
              type="button"
              variant="destructive"
              onClick={() => void onTrigger()}
              disabled={sending || registered}
              aria-busy={sending}
              className="h-12 w-full text-base font-bold"
            >
              {sending ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
                  Registrando alerta...
                </>
              ) : registered ? (
                <>
                  <Check className="mr-2 h-5 w-5" aria-hidden="true" />
                  Alerta já registrado
                </>
              ) : (
                <>
                  <AlertTriangle className="mr-2 h-5 w-5" aria-hidden="true" />
                  Acionar emergência
                </>
              )}
            </Button>

            <Button
              type="button"
              onClick={() => void onShare()}
              variant="outline"
              disabled={sending}
              className="h-10 w-full"
            >
              <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Compartilhar dados da viagem
            </Button>

            <Button
              type="button"
              onClick={() => onOpenChange(false)}
              variant="ghost"
              disabled={sending}
              className="w-full text-muted-foreground"
            >
              {registered ? "Fechar" : "Cancelar. Estou bem"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function SecurityChecklist({
  isVerified = false,
}: {
  isVerified?: boolean;
}) {
  const features = [
    {
      label: "Verificação de motorista",
      done: isVerified,
      icon: <Shield className="h-3 w-3" aria-hidden="true" />,
    },
    {
      label: "Botão de emergência",
      done: true,
      icon: <AlertTriangle className="h-3 w-3" aria-hidden="true" />,
    },
    {
      label: "Compartilhamento de viagem",
      done: true,
      icon: <Share2 className="h-3 w-3" aria-hidden="true" />,
    },
    {
      label: "Histórico de corridas",
      done: true,
      icon: <Phone className="h-3 w-3" aria-hidden="true" />,
    },
    {
      label: "Identificação de usuários",
      done: true,
      icon: <Users className="h-3 w-3" aria-hidden="true" />,
    },
  ];

  return (
    <div className="space-y-1.5">
      {features.map((feature) => (
        <div key={feature.label} className="flex items-center gap-2">
          <div
            className={cn(
              "flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
              feature.done
                ? "bg-success/10 text-success"
                : "bg-muted text-muted-foreground",
            )}
          >
            {feature.done ? (
              <Check className="h-3 w-3" aria-hidden="true" />
            ) : (
              feature.icon
            )}
          </div>
          <span
            className={cn(
              "text-xs",
              feature.done ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {feature.label}
          </span>
        </div>
      ))}
    </div>
  );
}
