import { useRef, useState } from "react";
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
import type { EmergencyLocationSource } from "@/core/safety/types";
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

/** Texto só vale como fato se for string não-branca; resto = desconhecido. */
function cleanText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function cleanLocation(result: unknown): {
  location: { latitude: number; longitude: number; accuracy?: number } | null;
  source: EmergencyLocationSource | undefined;
} {
  const coords = (result as { coords?: Record<string, unknown> } | null)?.coords;
  const latitude = coords?.latitude;
  const longitude = coords?.longitude;
  if (
    typeof latitude !== "number" || !Number.isFinite(latitude) ||
    latitude < -90 || latitude > 90 ||
    typeof longitude !== "number" || !Number.isFinite(longitude) ||
    longitude < -180 || longitude > 180
  ) {
    return { location: null, source: undefined };
  }
  const accuracy = coords?.accuracy;
  const rawSource = cleanText((result as { source?: unknown }).source);
  const source: EmergencyLocationSource =
    rawSource === "gps" || rawSource === "cache" || rawSource === "ip"
      ? rawSource
      : "unknown";
  return {
    location: {
      latitude,
      longitude,
      ...(typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy >= 0
        ? { accuracy }
        : {}),
    },
    source,
  };
}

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
  // Estado amarrado a perfil+corrida: trocar de conta/corrida não herda
  // diálogo aberto, envio em voo nem o resultado tardio do contexto anterior.
  const profileId = cleanText(activeProfile?.id);
  const rideId = cleanText(ride?.id);
  const contextKey = `${profileId ?? ""}|${rideId ?? ""}`;
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const isOpen = openKey === contextKey;
  const sending = sendingKey === contextKey;
  const sendingRef = useRef<Set<string>>(new Set());
  const sharingRef = useRef(false);
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const setIsOpen = (open: boolean) =>
    setOpenKey(open ? contextKey : null);
  const [registeredKey, setRegisteredKey] = useState<string | null>(null);
  const registered = registeredKey === contextKey;
  const [locationPreview, setLocationPreview] = useState<string | null>(null);

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (open) {
      // Prévia honesta: última posição conhecida com fonte+idade.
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
      setRegisteredKey(null);
      setLocationPreview(null);
    }
  };

  const driverName = cleanText(ride?.driver?.name);
  const vehiclePlate = cleanText(ride?.driver?.vehicle_plate);
  const vehicleModel = cleanText(ride?.driver?.vehicle_model);
  const origin = cleanText(ride?.origin);
  const destination = cleanText(ride?.destination);
  const isVerified = ride?.driver?.is_verified === true;

  const handleTrigger = async () => {
    if (!profileId) {
      toast.error("Usuário não autenticado");
      return;
    }
    // Guarda síncrona: dois cliques no mesmo tick não duplicam o SOS
    // (o estado `sending` só desabilita após o próximo render).
    if (registered) return;
    if (sendingRef.current.has(contextKey)) return;
    sendingRef.current.add(contextKey);
    setSendingKey(contextKey);
    const key = contextKey;

    try {
      // SOS busca GPS fresco: sem cache e sem fallback de IP fingindo
      // posição atual; falha usa última conhecida rotulada.
      let candidate: SosLocationCandidate | null = null;
      let locationSource: string | undefined;

      try {
        const geoResult = await GeolocationService.getCurrentLocation({
          useCache: false,
          allowIpFallback: false,
        });
        const cleaned = cleanLocation(geoResult);
        candidate = cleaned.location
          ? {
              ...cleaned.location,
              source: cleaned.source ?? "unknown",
              capturedAtMs: geoResult.coords.timestamp,
            }
          : null;
        locationSource = cleaned.source;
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
          locationSource = cached.source;
        }
      }

      const assessment = assessSosLocation(candidate);

      const result = await createAlert({
        profileId,
        rideId,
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
          driverProfileId: cleanText(ride?.driver?.id),
          driverName,
          vehiclePlate,
          origin,
          destination,
          locationSource,
          timestamp: new Date().toISOString(),
        },
        description:
          `Alerta SOS acionado${rideId ? ` durante corrida ${rideId}` : ""}. ` +
          `${assessment.label}.`,
      });

      if (contextRef.current !== key) return;
      if (result?.success !== true) {
        logger.error("Erro ao salvar alerta:", result?.error);
        toast.error(getFriendlyErrorMessage(result?.error, "Erro ao enviar alerta"));
        return;
      }

      // Registrar ≠ notificar: zero contatos/falha/erro viram aviso
      // explícito, nunca o mesmo sucesso de contato notificado.
      setRegisteredKey(key);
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
      if (contextRef.current !== key) return;
      logger.error("Erro ao acionar emergência:", error);
      toast.error("Erro ao enviar alerta. Tente novamente.");
    } finally {
      sendingRef.current.delete(key);
      setSendingKey((prev) => (prev === key ? null : prev));
    }
  };

  const handleShareRide = async () => {
    if (sharingRef.current) return;
    const lines = [
      `Estou em uma viagem${driverName ? ` com ${driverName}` : ""}`,
      ...(vehiclePlate ? [`Placa: ${vehiclePlate}`] : []),
      ...(origin ? [`De: ${origin}`] : []),
      ...(destination ? [`Para: ${destination}`] : []),
    ];
    const text = ride ? lines.join("\n") : "Estou em uma viagem agora";

    sharingRef.current = true;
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
    } finally {
      sharingRef.current = false;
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
                  {driverName || "Motorista"}
                </p>
                <p className="truncate text-[0.6rem] text-muted-foreground">
                  {[vehicleModel, vehiclePlate]
                    .filter(Boolean)
                    .join(" · ") || "Dados do veículo indisponíveis"}
                  {isVerified ? " · Verificado" : ""}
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
                Motorista: {cleanText(ride.driver?.name) || "N/A"}
              </p>
              <p className="text-xs text-foreground">
                Placa: {cleanText(ride.driver?.vehicle_plate) || "N/A"}
              </p>
              <p className="text-xs text-foreground">
                Destino: {cleanText(ride.destination) || "N/A"}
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
      done: isVerified === true,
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
