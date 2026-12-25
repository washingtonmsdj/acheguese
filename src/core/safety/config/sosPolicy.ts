/**
 * sosPolicy — SSOT da honestidade do SOS no cliente.
 *
 * Regras (sem legado, fail-closed na apresentação):
 * - Só posição GPS fresca (idade <= SOS_FRESH_LOCATION_MAX_AGE_MS) é
 *   posição ATUAL. Cache (TTL de até 15 min), IP (aproximado, ~km) e
 *   GPS antigo são última posição conhecida ROTULADA com fonte+idade,
 *   nunca enviados/exibidos como atuais.
 * - Registrar o alerta ≠ notificar contatos: zero contatos, falha de
 *   todos e erro desconhecido têm desfechos próprios, nunca o mesmo
 *   "sucesso" de quem teve contato notificado.
 * - Erro ≠ vazio: `unknown_error` é distinto de `no_contacts`.
 *
 * Puro e testável: quem chama (EmergencyButton, SafetyService) só
 * coleta a candidata e exibe/envia o que esta política decide.
 */
import type {
  EmergencyAlert,
  EmergencyAlertLocation,
  EmergencyContactDeliverySummary,
  EmergencyDeliveryOutcome,
  EmergencyLocationProvenance,
  EmergencyLocationSource,
} from "../types";

/** Idade máxima para GPS contar como posição atual no SOS. */
export const SOS_FRESH_LOCATION_MAX_AGE_MS = 60_000;

/** Tolerância de relógio adiantado antes de descartar a captura. */
const SOS_MAX_CLOCK_SKEW_MS = 60_000;

export interface SosLocationCandidate {
  latitude: number;
  longitude: number;
  accuracy?: number;
  source: EmergencyLocationSource;
  /** Epoch ms da captura; ausente = idade desconhecida. */
  capturedAtMs?: number;
}

export type SosLocationAssessment =
  | {
      kind: "current";
      location: EmergencyAlertLocation & { source: "gps" };
      label: string;
    }
  | {
      kind: "last_known";
      lastKnown: EmergencyAlertLocation;
      label: string;
    }
  | { kind: "unavailable"; label: string };

const SOURCE_LABEL: Record<EmergencyLocationSource, string> = {
  gps: "GPS",
  cache: "cache do aparelho",
  ip: "aproximação por IP",
  unknown: "fonte desconhecida",
};

export function formatSosAge(ageMs: number): string {
  if (ageMs < 5_000) return "agora";
  if (ageMs < 60_000) return `há ${Math.round(ageMs / 1_000)} s`;
  const minutes = Math.floor(ageMs / 60_000);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest > 0 ? `há ${hours} h ${rest} min` : `há ${hours} h`;
}

function hasValidCoordinates(candidate: SosLocationCandidate): boolean {
  return (
    Number.isFinite(candidate.latitude) &&
    Number.isFinite(candidate.longitude) &&
    candidate.latitude >= -90 &&
    candidate.latitude <= 90 &&
    candidate.longitude >= -180 &&
    candidate.longitude <= 180
  );
}

export function assessSosLocation(
  candidate: SosLocationCandidate | null | undefined,
  nowMs: number = Date.now(),
): SosLocationAssessment {
  if (!candidate || !hasValidCoordinates(candidate)) {
    return { kind: "unavailable", label: "Sem localização disponível" };
  }

  const capturedAtMs =
    candidate.capturedAtMs != null && Number.isFinite(candidate.capturedAtMs)
      ? candidate.capturedAtMs
      : undefined;
  const rawAgeMs = capturedAtMs != null ? nowMs - capturedAtMs : undefined;

  // Captura muito no futuro: relógio não confiável, não fingir idade.
  if (rawAgeMs != null && rawAgeMs < -SOS_MAX_CLOCK_SKEW_MS) {
    return { kind: "unavailable", label: "Sem localização confiável" };
  }
  const ageMs = rawAgeMs != null ? Math.max(0, rawAgeMs) : undefined;
  const accuracy =
    candidate.accuracy != null && Number.isFinite(candidate.accuracy)
      ? candidate.accuracy
      : undefined;
  const accuracyLabel =
    accuracy != null ? `, precisão ±${Math.round(accuracy)} m` : "";

  if (
    candidate.source === "gps" &&
    ageMs != null &&
    ageMs <= SOS_FRESH_LOCATION_MAX_AGE_MS
  ) {
    return {
      kind: "current",
      location: {
        latitude: candidate.latitude,
        longitude: candidate.longitude,
        accuracy,
        source: "gps",
        capturedAt: new Date(capturedAtMs as number).toISOString(),
        ageMs,
      },
      label: `Posição GPS atual (${formatSosAge(ageMs)}${accuracyLabel})`,
    };
  }

  const ageLabel =
    ageMs != null ? formatSosAge(ageMs) : "de idade desconhecida";
  return {
    kind: "last_known",
    lastKnown: {
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      accuracy,
      source: candidate.source,
      capturedAt:
        capturedAtMs != null
          ? new Date(capturedAtMs).toISOString()
          : undefined,
      ageMs,
    },
    label:
      `Sem posição atual — última conhecida ${ageLabel} ` +
      `(fonte: ${SOURCE_LABEL[candidate.source]}${accuracyLabel}), ` +
      "registrada como antiga, não como atual",
  };
}

/**
 * Metadata de proveniência enviada com o alerta. Posição atual vai nas
 * colunas do alerta; antiga/aproximada vai só em `lastKnownLocation`,
 * rotulada, para a triagem não a confundir com a posição de agora.
 */
export function buildSosLocationMetadata(
  assessment: SosLocationAssessment,
): {
  locationProvenance: EmergencyLocationProvenance;
  lastKnownLocation?: EmergencyAlertLocation;
} {
  if (assessment.kind === "current") {
    const { location } = assessment;
    return {
      locationProvenance: {
        source: "gps",
        capturedAt: location.capturedAt,
        ageMs: location.ageMs,
        accuracy: location.accuracy,
        isCurrent: true,
      },
    };
  }
  if (assessment.kind === "last_known") {
    const { lastKnown } = assessment;
    return {
      locationProvenance: {
        source: lastKnown.source ?? "unknown",
        capturedAt: lastKnown.capturedAt,
        ageMs: lastKnown.ageMs,
        accuracy: lastKnown.accuracy,
        isCurrent: false,
      },
      lastKnownLocation: lastKnown,
    };
  }
  return { locationProvenance: { source: "unavailable", isCurrent: false } };
}

export function classifySosDeliveryOutcome(
  summary: Pick<
    EmergencyContactDeliverySummary,
    | "contactsAttempted"
    | "contactsNotified"
    | "inProgress"
    | "reconciliationRequired"
    | "cancelled"
    | "failed"
  >,
  error?: string,
): EmergencyDeliveryOutcome {
  if (error) return "unknown_error";
  if (summary.contactsAttempted === 0) return "no_contacts";
  const notNotified =
    summary.failed + summary.cancelled + summary.reconciliationRequired;
  if (summary.contactsNotified > 0) {
    return notNotified > 0 ? "partial" : "notified";
  }
  if (summary.inProgress > 0 && notNotified === 0) return "in_progress";
  return "none_notified";
}

export interface SosOutcomeMessage {
  tone: "success" | "warning";
  title: string;
  description: string;
}

/**
 * Mensagem honesta pós-registro: sucesso só quando ao menos um contato
 * foi notificado sem falhas; todo o resto é aviso explícito, sempre
 * com fonte+idade da posição (ou a ausência dela).
 */
export function buildSosOutcomeMessage(input: {
  delivery?: EmergencyContactDeliverySummary;
  locationLabel: string;
}): SosOutcomeMessage {
  const { delivery, locationLabel } = input;
  const outcome = delivery?.outcome ?? "unknown_error";

  switch (outcome) {
    case "notified": {
      const pending =
        delivery && delivery.inProgress > 0
          ? ` ${delivery.inProgress} notificação(ões) ainda em andamento.`
          : "";
      return {
        tone: "success",
        title: "Alerta registrado e contatos notificados",
        description:
          `${delivery?.contactsNotified ?? 0} contato(s) de emergência ` +
          `notificado(s).${pending} ${locationLabel}.`,
      };
    }
    case "partial":
      return {
        tone: "warning",
        title: "Alerta registrado — notificação parcial",
        description:
          `${delivery?.contactsNotified ?? 0} de ` +
          `${delivery?.contactsAttempted ?? 0} contato(s) notificado(s); ` +
          `o restante falhou ou não confirmou. ${locationLabel}.`,
      };
    case "in_progress":
      return {
        tone: "warning",
        title: "Alerta registrado — notificação sem confirmação",
        description:
          "O envio aos contatos está em andamento e ainda não foi " +
          `confirmado. ${locationLabel}.`,
      };
    case "no_contacts":
      return {
        tone: "warning",
        title: "Alerta registrado — nenhum contato notificado",
        description:
          "Você não tem contatos de emergência configurados, então " +
          `ninguém foi avisado por este alerta. ${locationLabel}.`,
      };
    case "none_notified":
      return {
        tone: "warning",
        title: "Alerta registrado — contatos não notificados",
        description:
          "Nenhum contato de emergência confirmou o recebimento " +
          `(${delivery?.failed ?? 0} falha(s)). ${locationLabel}.`,
      };
    case "unknown_error":
    default:
      return {
        tone: "warning",
        title: "Alerta registrado — notificação não confirmada",
        description:
          "Não foi possível confirmar a notificação dos contatos de " +
          `emergência. ${locationLabel}.`,
      };
  }
}

/**
 * Rótulo fonte+idade a partir do alerta já registrado (colunas =
 * posição atual GPS; metadata.lastKnownLocation = antiga rotulada).
 * Para qualquer tela/toast que fale da localização do SOS.
 */
export function sosLocationLabelFromAlert(
  alert: Pick<EmergencyAlert, "location" | "metadata"> | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (alert?.location) {
    return assessSosLocation(
      {
        latitude: alert.location.latitude,
        longitude: alert.location.longitude,
        accuracy: alert.location.accuracy,
        source: alert.location.source ?? "unknown",
        capturedAtMs: alert.location.capturedAt
          ? Date.parse(alert.location.capturedAt)
          : alert.location.ageMs != null
            ? nowMs - alert.location.ageMs
            : undefined,
      },
      nowMs,
    ).label;
  }
  const lastKnown = alert?.metadata?.lastKnownLocation;
  if (lastKnown) {
    return assessSosLocation(
      {
        latitude: lastKnown.latitude,
        longitude: lastKnown.longitude,
        accuracy: lastKnown.accuracy,
        source: lastKnown.source ?? "unknown",
        capturedAtMs: lastKnown.capturedAt
          ? Date.parse(lastKnown.capturedAt)
          : lastKnown.ageMs != null
            ? nowMs - lastKnown.ageMs
            : undefined,
      },
      nowMs,
    ).label;
  }
  return "Sem localização disponível";
}
