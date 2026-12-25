/**
 * Politica de afirmacao da prova de entrega (onda280, readiness do
 * modulo pausado — nao ativa nada).
 *
 * Juiz unico de leitura: prova so e afirmavel quando (a) o estado
 * SSOT ja e delivered/completed e (b) ha ao menos um campo provado
 * no contrato vigente (photo_url/code/observation, mesmos tetos do
 * portao de escrita `sanitizeProofOfDelivery`). Presenca bruta nao
 * prova nada: `{}` , `{ signed_at }` sozinho, campo fora do contrato
 * ou prova gravada antes da entrega (requested/in_delivery/cancelled/
 * failed/desconhecido) nunca viram "comprovante registrado" nem
 * promovem a tela a concluida — quem conclui e o estado, nao a prova.
 *
 * `signed_at` e carimbo de quem gravou: na leitura so e exibido se
 * for data valida e nunca conta como prova sozinho; na escrita o
 * cliente nao o forja nem o reutiliza (ver OrderDeliverySSOTService).
 */

import {
  sanitizeProofOfDelivery,
  type ProvenProofOfDelivery,
} from "../../services/rideTransitionInput";
import { RIDE_STATE } from "../../core/RideStateMachine";

export interface AssertableDeliveryProof extends ProvenProofOfDelivery {
  signed_at?: string;
}

const PROOF_KEYS = new Set(["photo_url", "code", "observation", "signed_at"]);

/** Estados em que a prova pode ser afirmada (entrega ja concluida). */
export const DELIVERY_PROOF_ASSERTABLE_STATUSES: ReadonlySet<string> =
  new Set([RIDE_STATE.DELIVERED, RIDE_STATE.COMPLETED]);

/**
 * Leitura fail-closed da prova gravada: devolve so os campos provados
 * (aparados, dentro do teto) ou null. Linha suja nao ganha comprovante.
 */
export function resolveProvenDeliveryProof(
  value: unknown,
): AssertableDeliveryProof | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const raw = value as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (!PROOF_KEYS.has(key)) return null;
  }

  let proven: ProvenProofOfDelivery;
  try {
    proven = sanitizeProofOfDelivery({
      photo_url: raw.photo_url,
      code: raw.code,
      observation: raw.observation,
    });
  } catch {
    return null;
  }

  const signedAt =
    typeof raw.signed_at === "string" && raw.signed_at.trim()
      ? raw.signed_at.trim()
      : null;
  return signedAt && !Number.isNaN(Date.parse(signedAt))
    ? { ...proven, signed_at: signedAt }
    : proven;
}

/** Prova afirmavel = estado entregue/concluido E campo provado. */
export function isDeliveryProofAssertable(
  status: string | null | undefined,
  value: unknown,
): boolean {
  return (
    typeof status === "string" &&
    DELIVERY_PROOF_ASSERTABLE_STATUSES.has(status) &&
    resolveProvenDeliveryProof(value) !== null
  );
}

/**
 * ETA afirmavel em minutos: so inteiro positivo finito. Negativo,
 * zero, fracionario, NaN/Infinity ou texto de metadata mutavel nao
 * viram "Previsao: X min" (o estado valido e julgado na tela:
 * somente in_delivery, nunca stale/concluido/cancelado).
 */
export function resolveAssertableEtaMinutes(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;
}
