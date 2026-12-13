/**
 * RIDE TRANSITION INPUT - Portão de escrita das transições operacionais
 *
 * Juiz único dos valores livres que cruzam pro broker `mobility-rpc` nas
 * transições de estado (onda48): o motivo de auditoria (`reason`) e a prova
 * de entrega (`proofOfDelivery` do comando `confirm_delivery`).
 *
 * O contrato a jusante já existe e é estrito — o defeito era a camada do app
 * repassar o valor cru e deixar o usuário ler o erro em inglês:
 * - Broker `mobility-rpc`: `optionalAuditReason` apara o motivo e recusa
 *   acima de 1000 caracteres ("Audit reason is too long"); a prova só é
 *   lida no `confirm_delivery`, via `requireObject`.
 * - RPC atômica vigente (`mobility_transition_delivery_state_atomic`,
 *   base G70): a prova aceita só as chaves `photo_url`/`code`/`observation`,
 *   todas texto, com tetos após o trim de 2048/128/1000, exige ao menos um
 *   campo provado e grava só os campos aparados não vazios (22023 em inglês
 *   em qualquer desvio).
 *
 * Aqui o mesmo contrato é julgado antes da viagem, com erro em PT: valor
 * sem prova não cruza pro broker.
 */

export const TRANSITION_REASON_MAX_LENGTH = 1000;

export const PROOF_OF_DELIVERY_PHOTO_URL_MAX_LENGTH = 2048;
export const PROOF_OF_DELIVERY_CODE_MAX_LENGTH = 128;
export const PROOF_OF_DELIVERY_OBSERVATION_MAX_LENGTH = 1000;

export interface ProvenProofOfDelivery {
  photo_url?: string;
  code?: string;
  observation?: string;
}

const PROOF_FIELD_LIMITS = [
  ["photo_url", "Foto da entrega", PROOF_OF_DELIVERY_PHOTO_URL_MAX_LENGTH],
  ["code", "Código da entrega", PROOF_OF_DELIVERY_CODE_MAX_LENGTH],
  ["observation", "Observação da entrega", PROOF_OF_DELIVERY_OBSERVATION_MAX_LENGTH],
] as const;

/**
 * Motivo de auditoria da transição: ausência/branco viram ausência; texto
 * presente é aparado e precisa caber no teto do broker (1000). Acima do
 * teto ou com tipo errado, recusa em PT antes do broker.
 */
export function sanitizeTransitionReason(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new Error("Motivo da transição inválido.");
  }
  const normalized = value.trim();
  if (!normalized) return undefined;
  if (normalized.length > TRANSITION_REASON_MAX_LENGTH) {
    throw new Error(
      `Motivo da transição excede o limite de ${TRANSITION_REASON_MAX_LENGTH} caracteres.`,
    );
  }
  return normalized;
}

/**
 * Prova de entrega do `confirm_delivery`: objeto com ao menos um campo
 * provado entre `photo_url`, `code` e `observation` — cada um texto,
 * aparado e dentro do teto da RPC vigente; campo vazio é descartado (a RPC
 * grava `NULL` nele) e campo fora do contrato é recusado.
 */
export function sanitizeProofOfDelivery(value: unknown): ProvenProofOfDelivery {
  if (value === null || value === undefined || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(
      "Informe ao menos uma prova de entrega: foto, código ou observação.",
    );
  }

  const raw = value as Record<string, unknown>;
  const knownFields = new Set<string>(PROOF_FIELD_LIMITS.map(([field]) => field));
  for (const key of Object.keys(raw)) {
    if (!knownFields.has(key)) {
      throw new Error(`Prova de entrega contém campo não suportado: ${key}.`);
    }
  }

  const proven: ProvenProofOfDelivery = {};
  for (const [field, label, maxLength] of PROOF_FIELD_LIMITS) {
    const fieldValue = raw[field];
    if (fieldValue === undefined || fieldValue === null) continue;
    if (typeof fieldValue !== "string") {
      throw new Error(`${label} inválida.`);
    }
    const normalized = fieldValue.trim();
    if (!normalized) continue;
    if (normalized.length > maxLength) {
      throw new Error(`${label} excede o limite de ${maxLength} caracteres.`);
    }
    proven[field] = normalized;
  }

  if (Object.keys(proven).length === 0) {
    throw new Error(
      "Informe ao menos uma prova de entrega: foto, código ou observação.",
    );
  }
  return proven;
}
