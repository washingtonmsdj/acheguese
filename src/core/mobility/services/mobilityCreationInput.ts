/**
 * Juiz da escrita de criacao de corrida/entrega (onda47).
 *
 * Ate a onda46, todas as escritas do modulo tinham portao no app —
 * exceto a criacao: `MobilityCreationService` so conferia a presenca
 * da cotacao e repassava os demais valores crus pro broker
 * `mobility-create-rpc`. Quem chamava o servico direto (a fronteira
 * exportada) mandava assentos 0/9/fracionario/NaN, textos gigantes,
 * horario invalido, tipo de origem/tamanho de pacote fora do
 * conjunto e UUID malformado — tudo morria no broker, cujo erro de
 * validacao (em ingles: "Invalid availableSeats", "origin is too
 * long") e lancado cru pelo cliente do broker e exibido ao usuario.
 *
 * Este arquivo espelha EXATAMENTE o contrato vigente do broker
 * (`supabase/functions/mobility-create-rpc/index.ts`), que por sua
 * vez alimenta as RPCs atomicas que truncam texto nos mesmos tetos
 * (500/1000/80) e recusam assentos fora de 1..8 com 22023:
 * - textos opcionais: trim, branco vira ausencia, teto por campo;
 * - nome de quem recebe: obrigatorio, teto 200;
 * - assentos: inteiro entre 1 e 8, padrao 1;
 * - horario de saida: instante valido, normalizado pra ISO;
 * - cotacao e ids de origem: formato UUID;
 * - tipo de origem e tamanho do pacote: conjuntos fechados.
 * Erros em PT, lancados antes de qualquer chamada ao broker.
 */

import { isValidUUID } from "@/shared/utils/validation";
import {
  MOBILITY_AVAILABLE_SEATS_MAX,
  MOBILITY_AVAILABLE_SEATS_MIN,
  isValidAvailableSeats,
} from "@/core/mobility/core/mobilityLoadCapacity";

export const MOBILITY_CREATION_ORIGIN_MAX_LENGTH = 500;
export const MOBILITY_CREATION_DESTINATION_MAX_LENGTH = 500;
export const MOBILITY_CREATION_OBSERVATION_MAX_LENGTH = 1000;
export const MOBILITY_CREATION_PAYMENT_METHOD_MAX_LENGTH = 80;
export const MOBILITY_CREATION_RECIPIENT_NAME_MAX_LENGTH = 200;
export const MOBILITY_CREATION_RECIPIENT_PHONE_MAX_LENGTH = 80;
export const MOBILITY_CREATION_DELIVERY_NOTES_MAX_LENGTH = 1000;
export const MOBILITY_CREATION_PACKAGE_DESCRIPTION_MAX_LENGTH = 1000;
// Limites de assentos: SSOT em core/mobilityLoadCapacity (onda277).
export const MOBILITY_CREATION_AVAILABLE_SEATS_MIN =
  MOBILITY_AVAILABLE_SEATS_MIN;
export const MOBILITY_CREATION_AVAILABLE_SEATS_MAX =
  MOBILITY_AVAILABLE_SEATS_MAX;

export const MOBILITY_DELIVERY_SOURCE_TYPES = [
  "passenger",
  "business",
  "gastronomy",
  "service",
] as const;

export const MOBILITY_PACKAGE_SIZES = ["small", "medium", "large"] as const;

// Formato canônico único cliente/broker (`isValidUUID` dos dois lados;
// o broker `mobility-create-rpc` migrou no lote Edge do ratchet — o efeito lá só
// vale com o deploy da função no lote Edge aprovado).
export function assertValidMobilityQuoteId(value: unknown): string {
  if (typeof value !== "string" || !isValidUUID(value.trim())) {
    throw new Error("Cotação de preço da mobilidade inválida ou ausente.");
  }
  return value.trim();
}

export function sanitizeCreationOptionalText(
  value: unknown,
  fieldLabel: string,
  maxLength: number,
): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new Error(`${fieldLabel} inválido.`);
  }
  const normalized = value.trim();
  if (!normalized) return null;
  if (normalized.length > maxLength) {
    throw new Error(`${fieldLabel} excede o limite de ${maxLength} caracteres.`);
  }
  return normalized;
}

export function requireCreationRecipientName(value: unknown): string {
  const normalized = sanitizeCreationOptionalText(
    value,
    "Nome de quem recebe",
    MOBILITY_CREATION_RECIPIENT_NAME_MAX_LENGTH,
  );
  if (!normalized) {
    throw new Error("Nome de quem recebe é obrigatório.");
  }
  return normalized;
}

export function resolveCreationAvailableSeats(value: unknown): number {
  if (value === undefined || value === null) {
    return MOBILITY_CREATION_AVAILABLE_SEATS_MIN;
  }
  if (!isValidAvailableSeats(value)) {
    throw new Error(
      `Assentos disponíveis devem ser um número inteiro entre ${MOBILITY_CREATION_AVAILABLE_SEATS_MIN} e ${MOBILITY_CREATION_AVAILABLE_SEATS_MAX}.`,
    );
  }
  return value;
}

export function sanitizeCreationDepartureTime(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new Error("Horário de saída inválido.");
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Horário de saída inválido.");
  }
  return parsed.toISOString();
}

export function sanitizeCreationOptionalUuid(
  value: unknown,
  fieldLabel: string,
): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !isValidUUID(value.trim())) {
    throw new Error(`${fieldLabel} inválido.`);
  }
  return value.trim();
}

export function assertValidDeliverySourceType(value: unknown): string {
  if (
    typeof value !== "string" ||
    !(MOBILITY_DELIVERY_SOURCE_TYPES as readonly string[]).includes(value)
  ) {
    throw new Error("Tipo de origem da entrega inválido.");
  }
  return value;
}

export function resolveCreationPackageSize(value: unknown): string {
  if (value === undefined || value === null) return "small";
  if (
    typeof value !== "string" ||
    !(MOBILITY_PACKAGE_SIZES as readonly string[]).includes(value)
  ) {
    throw new Error("Tamanho do pacote inválido.");
  }
  return value;
}
