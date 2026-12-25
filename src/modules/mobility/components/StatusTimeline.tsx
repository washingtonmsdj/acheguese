import type { RideRequest } from "@/core/mobility/types";
import {
  isCancelledRideStatus,
  toCanonicalRideState,
} from "@/core/mobility/core/RideLifecycleStatus";
import { RIDE_STATE, type RideState } from "@/core/mobility/core/RideStateMachine";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";
import {
  AlertCircle,
  Car,
  CheckCircle2,
  FileText,
  MapPin,
  Search,
  User,
  XCircle,
  type LucideIcon,
} from "lucide-react";

interface StatusTimelineProps {
  ride: RideRequest;
}

interface TimelineStepDefinition {
  status: RideState;
  label: string;
  icon: LucideIcon;
  timestamp?: string | null;
}

const PASSENGER_RIDE_TIMELINE: readonly RideState[] = [
  RIDE_STATE.REQUESTED,
  RIDE_STATE.SEARCHING_DRIVER,
  RIDE_STATE.DRIVER_ASSIGNED,
  RIDE_STATE.DRIVER_ACCEPTED,
  RIDE_STATE.DRIVER_ARRIVING,
  RIDE_STATE.PASSENGER_BOARDED,
  RIDE_STATE.IN_PROGRESS,
  RIDE_STATE.COMPLETED,
];

/**
 * Estados canônicos fora da linha do passageiro (terminais sem cancelamento e
 * fluxo de entrega): nunca viram etapas pendentes de passageiro nem progresso
 * inventado — só o estado provado, com as etapas que o timestamp comprova.
 */
const OUT_OF_TIMELINE_LABELS: Partial<Record<RideState, string>> = {
  [RIDE_STATE.EXPIRED]: "Expirada sem motorista",
  [RIDE_STATE.FAILED]: "Corrida falhou",
  [RIDE_STATE.FAILED_DELIVERY]: "Entrega falhou",
  [RIDE_STATE.DELIVERED]: "Entregue",
  [RIDE_STATE.PICKUP_CONFIRMED]: "Coleta confirmada",
  [RIDE_STATE.IN_DELIVERY]: "Entrega em andamento",
};

const FAILURE_STATES = new Set<RideState>([
  RIDE_STATE.EXPIRED,
  RIDE_STATE.FAILED,
  RIDE_STATE.FAILED_DELIVERY,
]);

/** Timestamp só é prova se for data válida e já ocorrida (tolerância de relógio). */
function provenTimestamp(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getTime() > Date.now() + 5 * 60 * 1000) return null;
  return date;
}

export function StatusTimeline({ ride }: StatusTimelineProps) {
  const currentState = toCanonicalRideState(ride.status);
  const currentIndex = currentState
    ? PASSENGER_RIDE_TIMELINE.indexOf(currentState)
    : -1;

  const definitions: TimelineStepDefinition[] = [
    {
      status: RIDE_STATE.REQUESTED,
      label: "Pedido criado",
      icon: FileText,
      timestamp: ride.created_at,
    },
    {
      status: RIDE_STATE.SEARCHING_DRIVER,
      label: "Buscando motorista",
      icon: Search,
    },
    {
      status: RIDE_STATE.DRIVER_ASSIGNED,
      label: "Motorista encontrado · aguardando confirmação",
      icon: User,
      timestamp: ride.driver_assigned_at,
    },
    {
      status: RIDE_STATE.DRIVER_ACCEPTED,
      label: "Motorista confirmou",
      icon: CheckCircle2,
      timestamp: ride.accepted_at,
    },
    {
      status: RIDE_STATE.DRIVER_ARRIVING,
      label: "Motorista a caminho",
      icon: Car,
    },
    {
      status: RIDE_STATE.PASSENGER_BOARDED,
      label: "Passageiro embarcou",
      icon: User,
      timestamp: ride.passenger_on_board_at,
    },
    {
      status: RIDE_STATE.IN_PROGRESS,
      label: "Viagem em andamento",
      icon: Car,
      timestamp: ride.started_at,
    },
    {
      status: RIDE_STATE.COMPLETED,
      label: "Concluída",
      icon: CheckCircle2,
      timestamp: ride.completed_at,
    },
  ];

  const cancelled = isCancelledRideStatus(ride.status);
  // Estado fora da linha (terminal/entrega/desconhecido): o status é a prova;
  // timestamp de etapa futura não conclui etapa quando o estado atual, dentro
  // da linha, ainda não a alcançou (linha inconsistente não vira sucesso).
  const outsideTimeline = currentIndex < 0;

  const steps = definitions.map((step, index) => {
    const current = currentState === step.status;
    const timestampDate = provenTimestamp(step.timestamp);
    const completed =
      !current &&
      (currentState === RIDE_STATE.COMPLETED ||
        (currentIndex >= 0 && currentIndex > index) ||
        (outsideTimeline && timestampDate !== null));

    return { ...step, completed, current, timestampDate };
  });

  const relevantSteps = outsideTimeline
    ? steps.filter((step) => step.completed || step.current)
    : steps;
  const outsideLabel = cancelled
    ? null
    : currentState
      ? (OUT_OF_TIMELINE_LABELS[currentState] ?? null)
      : "Status em atualização";
  const cancelledAt = provenTimestamp(ride.cancelled_at);

  return (
    <div className="space-y-4">
      {relevantSteps.map((step, index) => (
        <div key={step.status} className="flex gap-3">
          <div className="flex flex-col items-center">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm ${
                step.completed
                  ? "border-primary bg-accent text-primary"
                  : step.current
                    ? "border-primary bg-card text-primary"
                    : "border-border bg-card text-muted-foreground"
              }`}
            >
              <step.icon className="h-4 w-4" aria-hidden="true" />
            </div>
            {index < relevantSteps.length - 1 && (
              <div
                className={`h-full w-0.5 flex-1 ${
                  step.completed ? "bg-primary" : "bg-border"
                }`}
                style={{ minHeight: "20px" }}
              />
            )}
          </div>

          <div className="flex-1 pb-4">
            <div className="flex items-center justify-between gap-3">
              <p
                className={`font-medium ${
                  step.completed
                    ? "text-foreground"
                    : step.current
                      ? "text-primary"
                      : "text-muted-foreground"
                }`}
              >
                {step.label}
              </p>
              {step.timestampDate && (
                <p className="text-xs text-muted-foreground">
                  {formatDistanceToNow(step.timestampDate, {
                    addSuffix: true,
                    locale: ptBR,
                  })}
                </p>
              )}
            </div>
            {step.current && (
              <p className="mt-1 text-xs text-muted-foreground">Estado atual</p>
            )}
          </div>
        </div>
      ))}

      {outsideLabel && (
        <div className="flex gap-3" role="status">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm ${
              currentState && FAILURE_STATES.has(currentState)
                ? "border-destructive/30 bg-destructive/10"
                : "border-border bg-muted"
            }`}
          >
            {currentState && FAILURE_STATES.has(currentState) ? (
              <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            )}
          </div>
          <p className="font-medium text-foreground">{outsideLabel}</p>
        </div>
      )}

      {cancelled && (
        <div className="flex gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-destructive bg-destructive/10 text-sm">
            <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <p className="font-medium text-destructive">Cancelada</p>
            {cancelledAt && (
              <p className="text-xs text-muted-foreground">
                {formatDistanceToNow(cancelledAt, {
                  addSuffix: true,
                  locale: ptBR,
                })}
              </p>
            )}
            {ride.cancellation_reason && (
              <p className="mt-1 text-xs text-muted-foreground">
                Motivo: {ride.cancellation_reason}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
