import { useMemo, useRef, useState } from "react";
import {
  TRUST_ACTOR_ROLES,
  TrustFeedbackForm,
  type TrustFeedbackReason,
  type TrustFeedbackSubmission,
  type TrustFeedbackTarget,
} from "@/core/trust";
import { MobilityTrustService } from "@/core/mobility/services/MobilityTrustService";
import type { MobilityRide } from "@/core/mobility/types/ride";
import { RIDE_STATUS } from "@/shared/types/constants";

interface DriverTrustFeedbackPanelProps {
  ride: MobilityRide;
}

const DRIVER_FEEDBACK_REASONS: TrustFeedbackReason[] = [
  { value: "smooth_operation", label: "Fluxo correto / sem problema", severity: "low" },
  { value: "passenger_no_show", label: "Cliente/passageiro ausente", severity: "medium" },
  { value: "invalid_address", label: "Endereco incorreto ou incompleto", severity: "medium" },
  { value: "pickup_delay", label: "Loja atrasou retirada", severity: "medium" },
  { value: "package_issue", label: "Pacote incorreto, aberto ou incompleto", severity: "high" },
  { value: "abusive_behavior", label: "Conduta abusiva ou insegura", severity: "critical" },
  { value: "payment_or_handoff_issue", label: "Problema no pagamento ou repasse", severity: "high" },
  { value: "other_operational_issue", label: "Outro problema operacional", severity: "medium" },
];

// Motivos que só existem numa entrega motoboy (retirada/pacote na loja).
const DELIVERY_ONLY_REASONS = new Set(["pickup_delay", "package_issue"]);

type RideKind = "delivery" | "passenger";

/**
 * Tipo provado da solicitação: `ride_mode` é o SSOT ("motoboy" | "ride") e
 * `type` ("entrega" | "viagem") é alias. Divergência entre os dois, ou nenhum
 * dos dois no contrato, é desconhecido — nunca vira "corrida" por omissão.
 */
function resolveRideKind(ride: MobilityRide): RideKind | null {
  const modeKind: RideKind | null =
    ride.ride_mode === "motoboy"
      ? "delivery"
      : ride.ride_mode === "ride"
        ? "passenger"
        : null;
  const typeKind: RideKind | null =
    ride.type === "entrega"
      ? "delivery"
      : ride.type === "viagem"
        ? "passenger"
        : null;

  if (modeKind && typeKind && modeKind !== typeKind) return null;
  return modeKind ?? typeKind;
}

function getFeedbackRoles(ride: MobilityRide): Set<string> {
  const value = ride.feedback_roles;
  if (!Array.isArray(value)) return new Set();
  return new Set(value.filter((role): role is string => typeof role === "string"));
}

interface PanelBodyProps {
  rideId: string;
  kind: RideKind;
  targets: TrustFeedbackTarget[];
}

function DriverTrustFeedbackPanelBody({ rideId, kind, targets }: PanelBodyProps) {
  const isDelivery = kind === "delivery";
  // Alvos já registrados nesta corrida: o formulário continua montado após o
  // sucesso, então sem esta trava o mesmo feedback podia ser reenviado e
  // duplicar o evento de confiança que alimenta a revisão admin.
  const [submittedTargetIds, setSubmittedTargetIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Trava síncrona: dois envios no mesmo tick (antes de qualquer render)
  // também não duplicam; erro libera para retry, sucesso não.
  const inFlightTargetIds = useRef<Set<string>>(new Set());

  const pendingTargets = targets.filter((target) => !submittedTargetIds.has(target.id));

  const reasons = useMemo(
    () =>
      isDelivery
        ? DRIVER_FEEDBACK_REASONS
        : DRIVER_FEEDBACK_REASONS.filter((reason) => !DELIVERY_ONLY_REASONS.has(reason.value)),
    [isDelivery],
  );

  if (pendingTargets.length === 0) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Feedback operacional já registrado para esta {isDelivery ? "entrega" : "corrida"}.
      </p>
    );
  }

  const handleSubmit = async (input: TrustFeedbackSubmission) => {
    const targetId = input.subjectProfileId;
    if (
      !pendingTargets.some((target) => target.id === targetId) ||
      inFlightTargetIds.current.has(targetId)
    ) {
      throw new Error("Feedback já registrado para este participante.");
    }
    inFlightTargetIds.current.add(targetId);
    try {
      const result = await MobilityTrustService.submitFeedback(rideId, input);
      setSubmittedTargetIds((previous) => new Set(previous).add(targetId));
      return result;
    } finally {
      inFlightTargetIds.current.delete(targetId);
    }
  };

  return (
    <TrustFeedbackForm
      // Remonta ao mudar o conjunto pendente: seleção/descrição de um alvo
      // registrado não vazam para o próximo participante.
      key={pendingTargets.map((target) => target.id).join(",")}
      title={isDelivery ? "Feedback da entrega" : "Feedback da corrida"}
      notice="Feedback privado operacional. Serve para padroes de confianca e revisao admin, sem exposicao publica."
      targets={pendingTargets}
      reasons={reasons}
      enabled
      compact
      onSubmit={handleSubmit}
    />
  );
}

export function DriverTrustFeedbackPanel({ ride }: DriverTrustFeedbackPanelProps) {
  const rideId = typeof ride.id === "string" ? ride.id.trim() : "";
  const kind = resolveRideKind(ride);
  const feedbackRoles = getFeedbackRoles(ride);

  const targets = useMemo<TrustFeedbackTarget[]>(() => {
    if (!kind) return [];
    const result: TrustFeedbackTarget[] = [];

    if (feedbackRoles.has("customer")) {
      result.push({
        id: "customer",
        label: kind === "delivery" ? "Cliente da entrega" : "Passageiro",
        subjectRole: TRUST_ACTOR_ROLES.CUSTOMER,
        helper: "Feedback privado sobre confianca operacional do solicitante.",
      });
    }

    // Loja só é contraparte numa entrega; numa corrida de passageiro o alvo
    // merchant é incoerente e não pode receber feedback do motorista.
    if (kind === "delivery" && feedbackRoles.has("merchant")) {
      result.push({
        id: "merchant",
        label: "Loja/restaurante",
        subjectRole: TRUST_ACTOR_ROLES.MERCHANT,
        helper: "Feedback privado do motoboy sobre retirada, pacote e operacao da loja.",
      });
    }

    return result;
  }, [feedbackRoles, kind]);

  // Fail-closed: sem identidade provada, sem tipo provado ou fora do estado
  // terminal concluído/entregue, não há feedback a registrar.
  if (
    !rideId ||
    !kind ||
    (ride.status !== RIDE_STATUS.COMPLETED && ride.status !== RIDE_STATUS.DELIVERED) ||
    targets.length === 0
  ) {
    return null;
  }

  // key por corrida: trava de duplicidade de uma corrida não bloqueia outra.
  return (
    <DriverTrustFeedbackPanelBody key={rideId} rideId={rideId} kind={kind} targets={targets} />
  );
}
