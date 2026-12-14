import { roundBrlAmount } from "@/shared/utils/currency";

type DeliveryOrderSourceType = "manual" | "business" | "gastronomy" | "service";

export interface DeliveryPricingSnapshot {
  items_subtotal: number;
  fee_charged_to_customer: number;
  order_total: number;
  courier_cost: number | null;
  margin: number | null;
  currency: "BRL";
  finalized_at?: string;
}

export interface DeliveryOrderSourceMetadata {
  business_name?: string | null;
  cuisine_type?: string | null;
  delivery_enabled?: boolean | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  delivery_address_id?: string | null;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  delivery_address?: string | null;
  delivery_street?: string | null;
  delivery_number?: string | null;
  delivery_postal_code?: string | null;
  delivery_zipcode?: string | null;
  delivery_complement?: string | null;
  delivery_reference?: string | null;
  delivery_neighborhood?: string | null;
  delivery_city?: string | null;
  delivery_state?: string | null;
  delivery_items_subtotal?: number | null;
  delivery_fee_customer?: number | null;
  delivery_order_total?: number | null;
  delivery_pricing?: DeliveryPricingSnapshot | null;
}

const DELIVERY_SOURCE_TYPES = new Set<DeliveryOrderSourceType>([
  "gastronomy",
  "business",
  "service",
]);

export interface BuildDeliveryPricingInput {
  itemsSubtotal: number;
  feeChargedToCustomer: number;
  orderTotal: number;
  courierCost?: number | null;
  margin?: number | null;
  finalizedAt?: string;
}

// Arredondamento de valor calculado (margem = fee - custo, poeira de
// float) delega ao SSOT; validação de casas é do isValidMoney abaixo.
function round2(value: number): number {
  return roundBrlAmount(value);
}

/** Dinheiro valido: finito, >= 0 e no maximo 2 casas (onda 10). */
export function isValidMoney(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    Math.abs(round2(value) - value) <= 1e-9
  );
}

function assertBuildMoney(value: number, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`delivery_pricing invalido: ${field} deve ser dinheiro >= 0.`);
  }
  return round2(value);
}

/**
 * Contrato do builder (ondas 10/23 reconciliadas): campo obrigatorio
 * invalido e erro de quem chama e lanca — snapshot sem subtotal/taxa/
 * total provados nao nasce. Campo opcional sem prova (courier_cost
 * negativo/NaN/infinito, margin nao finita) vira ausencia declarada
 * (null), nunca valor fingido nem derruba a leitura do pedido. Margem
 * depende do custo: courier sem prova derruba a margem junto, senao
 * margem calculada sobre custo corrompido (ex.: negativo) sobreviveria
 * inflada. Margem finita que nao fecha com fee - courier_cost segue
 * lancando: os dois valores foram afirmados e um deles esta errado.
 */
export function buildDeliveryPricingSnapshot(
  input: BuildDeliveryPricingInput,
): DeliveryPricingSnapshot {
  const fee = assertBuildMoney(input.feeChargedToCustomer, "fee_charged_to_customer");
  const courierUnproven =
    input.courierCost !== null &&
    input.courierCost !== undefined &&
    !(
      typeof input.courierCost === "number" &&
      Number.isFinite(input.courierCost) &&
      input.courierCost >= 0
    );
  const courierCost =
    !courierUnproven && typeof input.courierCost === "number"
      ? round2(input.courierCost)
      : null;
  // Courier ausente (null) nao derruba margem provada por outra via
  // (ex.: margem gravada lida no enriquecimento); courier presente mas
  // corrompido derruba, porque a margem afirmada nasceu dele.
  const margin =
    courierUnproven ||
    typeof input.margin !== "number" ||
    !Number.isFinite(input.margin)
      ? null
      : round2(input.margin);
  if (
    courierCost !== null &&
    margin !== null &&
    margin !== round2(fee - courierCost)
  ) {
    throw new Error(
      "delivery_pricing invalido: margin divergente de fee_charged_to_customer - courier_cost.",
    );
  }
  return {
    items_subtotal: assertBuildMoney(input.itemsSubtotal, "items_subtotal"),
    fee_charged_to_customer: fee,
    order_total: assertBuildMoney(input.orderTotal, "order_total"),
    courier_cost: courierCost,
    margin,
    currency: "BRL",
    ...(input.finalizedAt ? { finalized_at: input.finalizedAt } : {}),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Fail-closed na leitura do snapshot financeiro em source_metadata
 * (JSONB sem constraint): dinheiro invalido/divergente nao e exibido
 * nem repersistido — o campo cai para null e o caller usa o breakdown
 * SSOT do pedido. Margem pode ser negativa (taxa < custo do entregador),
 * mas tem que fechar com fee - courier_cost.
 */
export function parseDeliveryPricingSnapshot(
  value: unknown,
): DeliveryPricingSnapshot | null {
  const row = asRecord(value);
  if (!row) return null;
  if (row.currency !== undefined && row.currency !== "BRL") return null;
  if (
    !isValidMoney(row.items_subtotal) ||
    !isValidMoney(row.fee_charged_to_customer) ||
    !isValidMoney(row.order_total)
  ) {
    return null;
  }
  const courierCost =
    row.courier_cost === null || row.courier_cost === undefined
      ? null
      : isValidMoney(row.courier_cost)
        ? row.courier_cost
        : undefined;
  const margin =
    row.margin === null || row.margin === undefined
      ? null
      : typeof row.margin === "number" &&
          Number.isFinite(row.margin) &&
          Math.abs(round2(row.margin) - row.margin) <= 1e-9
        ? row.margin
        : undefined;
  if (courierCost === undefined || margin === undefined) return null;
  if (
    courierCost !== null &&
    margin !== null &&
    margin !== round2(row.fee_charged_to_customer - courierCost)
  ) {
    return null;
  }
  return {
    items_subtotal: row.items_subtotal,
    fee_charged_to_customer: row.fee_charged_to_customer,
    order_total: row.order_total,
    courier_cost: courierCost,
    margin,
    currency: "BRL",
    ...(typeof row.finalized_at === "string"
      ? { finalized_at: row.finalized_at }
      : {}),
  };
}

export function asDeliveryOrderSourceMetadata(
  sourceType: DeliveryOrderSourceType,
  metadata: Record<string, unknown> | undefined | null,
): DeliveryOrderSourceMetadata {
  if (!DELIVERY_SOURCE_TYPES.has(sourceType) || !metadata) return {};
  const parsed = { ...(metadata as DeliveryOrderSourceMetadata) };
  for (const field of [
    "delivery_items_subtotal",
    "delivery_fee_customer",
    "delivery_order_total",
  ] as const) {
    const value = metadata[field];
    parsed[field] =
      value === null || value === undefined
        ? null
        : isValidMoney(value)
          ? value
          : null;
  }
  parsed.delivery_pricing =
    metadata.delivery_pricing === null ||
    metadata.delivery_pricing === undefined
      ? null
      : parseDeliveryPricingSnapshot(metadata.delivery_pricing);
  return parsed;
}
