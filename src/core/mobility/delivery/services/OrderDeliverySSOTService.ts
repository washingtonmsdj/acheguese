/**
 * SSOT: core delivery/order orchestration
 *
 * Fase ativa:
 * - payment_mode: direct_to_merchant
 * - delivery_mode: merchant_own_fleet
 *
 * Fase futura (preparada, mas nao ativa):
 * - payment_mode: platform_checkout
 * - delivery_mode: platform_courier_network
 * - payout/split/settlement real
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { getErrorDetails } from "@/shared/utils/friendlyError";
import type {
  OrderActorRole,
  OrderTimelineEvent,
} from "../audit-timeline/types";
import { DELIVERY_MODE, type DeliveryMode } from "../delivery/types";
import { roundMoney } from "../order/money";
import {
  DELIVERY_OCCURRENCE_SEVERITY,
  DELIVERY_OCCURRENCE_STATUS,
  DELIVERY_OCCURRENCE_TYPE,
  type DeliveryOccurrence,
  type DeliveryOccurrenceSeverity,
} from "../incidents/types";
import { ORDER_SOURCE_TYPE } from "../order/types";
import type {
  AttachDeliveryProofInput,
  CreateOrderInput,
  CreateOrderItemInput,
  OrderOperationResult,
  OrderItemRecord,
  OrderRecord,
  OrderSourceContext,
  ReportDeliveryOccurrenceInput,
  ResolveDeliveryOccurrenceInput,
  TransitionFinancialStatusInput,
  TransitionLogisticsStatusInput,
  UpdateOrderNotesInput,
} from "../order/types";
import { OrderDraftService } from "../order/OrderDraftService";
import { isValidMoney } from "../order/sourceMetadata";
import { normalizeStructuredItem } from "../order/structuredItem";
import type {
  ParsedOrderItemAddonSnapshot,
  ParsedOrderItemSnapshot,
  ParsedOrderItemVariantSnapshot,
} from "../order/types";
import { PaymentContextService } from "../payment-context/PaymentContextService";
import {
  FINANCIAL_STATUS,
  PAYMENT_MODE,
  type FinancialStatus,
  type PaymentMode,
} from "../payment-context/types";
import type { DeliveryProof } from "../proof-of-delivery/types";
import { sanitizeProofOfDelivery } from "../../services/rideTransitionInput";
import { LOGISTICS_STATUS, type LogisticsStatus } from "../logistics/types";
import { SettlementContextService } from "../settlement-context/SettlementContextService";
import { DeliveryRpcService, type DeliveryRpcAction } from "./DeliveryRpcService";
import type { OrderFinancialBreakdown } from "../settlement-context/types";

const ORDER_TABLE = "orders";
const ORDER_ITEMS_TABLE = "order_items";
// PostgREST corta qualquer leitura sem range no teto do servidor (1000)
// em silencio: lista/stats afirmavam total menor que o real. Toda leitura
// de colecao deste SSOT pagina por range ate esgotar (ou ate o limit).
const READ_PAGE_SIZE = 1_000;
// .in() com milhares de ids estoura a URL; itens leem em lotes de ids.
const ORDER_ID_CHUNK_SIZE = 100;
const ORDER_TIMELINE_TABLE = "order_timeline_events";
const DELIVERY_OCCURRENCES_TABLE = "delivery_occurrences";

const DELIVERY_ACTIONS = {
  CREATE_ORDER: "createOrder",
  TRANSITION_LOGISTICS_STATUS: "transitionLogisticsStatus",
  MARK_PICKED_UP: "markPickedUp",
  ATTACH_DELIVERY_PROOF: "attachDeliveryProof",
  MARK_DELIVERED: "markDelivered",
  TRANSITION_FINANCIAL_STATUS: "transitionFinancialStatus",
  UPDATE_ORDER_NOTES: "updateOrderNotes",
  UPDATE_ORDER_SOURCE_METADATA: "updateOrderSourceMetadata",
  REPORT_OCCURRENCE: "reportOccurrence",
  RESOLVE_OCCURRENCE: "resolveOccurrence",
} as const;

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

function asProof(value: unknown): DeliveryProof | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as DeliveryProof;
}

// Fail-closed na leitura: DECIMAL corrompido/legado (constraints NOT
// VALID) nao vira R$ 0/NaN silencioso no mapper. Null, texto nao
// numerico, negativo, >2 casas ou breakdown divergente = erro
// explicito (callers ja convertem para success:false).
function moneyValue(value: unknown, field: string): number {
  const amount =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`Pedido corrompido: ${field} invalido.`);
  }
  const rounded = roundMoney(amount, field);
  if (Math.abs(rounded - amount) > 1e-9) {
    throw new Error(`Pedido corrompido: ${field} com mais de 2 casas.`);
  }
  return rounded;
}

function nullableMoneyValue(value: unknown, field: string): number | null {
  return value === null || value === undefined
    ? null
    : moneyValue(value, field);
}

export function parseFinancialBreakdown(
  row: Record<string, unknown>,
): OrderFinancialBreakdown {
  const breakdown: OrderFinancialBreakdown = {
    items_total: moneyValue(row.items_total, "items_total"),
    delivery_fee: moneyValue(row.delivery_fee, "delivery_fee"),
    discount_total: moneyValue(row.discount_total, "discount_total"),
    order_total: moneyValue(row.order_total, "order_total"),
    platform_fee_amount: nullableMoneyValue(
      row.platform_fee_amount,
      "platform_fee_amount",
    ),
    merchant_net_amount: nullableMoneyValue(
      row.merchant_net_amount,
      "merchant_net_amount",
    ),
    courier_amount: nullableMoneyValue(row.courier_amount, "courier_amount"),
  };
  const expectedTotal = roundMoney(
    breakdown.items_total + breakdown.delivery_fee - breakdown.discount_total,
    "order_total",
  );
  if (breakdown.order_total !== expectedTotal) {
    throw new Error(
      "Pedido corrompido: order_total divergente de items_total + delivery_fee - discount_total.",
    );
  }
  for (const field of [
    "platform_fee_amount",
    "merchant_net_amount",
    "courier_amount",
  ] as const) {
    const amount = breakdown[field];
    if (amount !== null && amount > breakdown.order_total) {
      throw new Error(`Pedido corrompido: ${field} supera order_total.`);
    }
  }
  if (
    breakdown.platform_fee_amount !== null &&
    breakdown.merchant_net_amount !== null &&
    breakdown.courier_amount !== null &&
    breakdown.merchant_net_amount !==
      roundMoney(
        breakdown.order_total -
          breakdown.platform_fee_amount -
          breakdown.courier_amount,
        "merchant_net_amount",
      )
  ) {
    throw new Error(
      "Pedido corrompido: merchant_net_amount divergente do split.",
    );
  }
  return breakdown;
}

const PAYMENT_MODE_VALUES = new Set<string>(Object.values(PAYMENT_MODE));
const DELIVERY_MODE_VALUES = new Set<string>(Object.values(DELIVERY_MODE));
const SOURCE_TYPE_VALUES = new Set<string>(Object.values(ORDER_SOURCE_TYPE));

export function assertPaymentMode(value: unknown): PaymentMode {
  if (typeof value !== "string" || !PAYMENT_MODE_VALUES.has(value)) {
    throw new Error("Pedido corrompido: payment_mode desconhecido.");
  }
  return value as PaymentMode;
}

export function assertDeliveryMode(value: unknown): DeliveryMode {
  if (typeof value !== "string" || !DELIVERY_MODE_VALUES.has(value)) {
    throw new Error("Pedido corrompido: delivery_mode desconhecido.");
  }
  return value as DeliveryMode;
}

function asSourceContext(row: Record<string, unknown>): OrderSourceContext {
  return {
    source_type:
      row.source_type === null || row.source_type === undefined
        ? ORDER_SOURCE_TYPE.MANUAL
        : typeof row.source_type === "string" &&
            SOURCE_TYPE_VALUES.has(row.source_type)
          ? (row.source_type as OrderSourceContext["source_type"])
          : (() => {
              throw new Error("Pedido corrompido: source_type desconhecido.");
            })(),
    source_id: (row.source_id as string | null) ?? null,
    source_reference: (row.source_reference as string | null) ?? null,
    source_metadata: asRecord(row.source_metadata),
  };
}

// Cast do item_snapshot fechado na origem: o snapshot e detalhe
// opcional (cozinha/recibo) e o cobrado vive nas colunas ja validadas
// acima, entao detalhe corrompido nao derruba o pedido inteiro -- mas
// tambem nao atravessa cru (objeto onde a tela espera texto, entrada
// nao-objeto derrubando o mapper, chave desconhecida vazando) nem
// sai fingido. Espelha as invariantes da escrita (OrderDraftService)
// como conjunto provado: nome provado de variante/addon fica, o
// dinheiro do detalhe so fica se fechar com o cobrado; sem prova,
// ausencia declarada (null).
function snapshotText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function snapshotId(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : null;
}

function parseSnapshotAddon(
  entry: unknown,
): ParsedOrderItemAddonSnapshot | null {
  const addon = asRecord(entry);
  const name = snapshotText(addon.name)?.trim();
  if (!name) return null;
  const proven =
    isValidMoney(addon.unit_price) &&
    Number.isInteger(addon.quantity) &&
    (addon.quantity as number) >= 1 &&
    (addon.quantity as number) <= 1_000 &&
    isValidMoney(addon.total_price) &&
    addon.total_price ===
      roundMoney(
        (addon.unit_price as number) * (addon.quantity as number),
        "item_snapshot.addons.total_price",
      );
  return {
    addon_id: snapshotId(addon.addon_id),
    name,
    unit_price: proven ? (addon.unit_price as number) : null,
    quantity: proven ? (addon.quantity as number) : null,
    total_price: proven ? (addon.total_price as number) : null,
  };
}

function parseItemSnapshot(
  value: unknown,
  charged: {
    quantity: number;
    unitPrice: number;
    addonsTotal: number;
    lineTotal: number;
  },
): ParsedOrderItemSnapshot {
  const snapshot = asRecord(value);

  const addons = (Array.isArray(snapshot.addons) ? snapshot.addons : [])
    .map(parseSnapshotAddon)
    .filter(
      (addon): addon is ParsedOrderItemAddonSnapshot => addon !== null,
    );
  // Detalhe provado item a item mas divergente do addons_total
  // cobrado nao prova nenhum: recibo/cozinha nao mostra addon nao
  // cobrado (nem cobra mais que o detalhe). Snapshot vazio com
  // addons_total > 0 segue valido (extra generico sem detalhe).
  if (
    addons.length > 0 &&
    addons.every((addon) => addon.total_price !== null) &&
    roundMoney(
      addons.reduce((total, addon) => total + (addon.total_price ?? 0), 0),
      "item_snapshot.addons_total",
    ) !== charged.addonsTotal
  ) {
    for (const addon of addons) {
      addon.unit_price = null;
      addon.quantity = null;
      addon.total_price = null;
    }
  }

  const variantRecord = asRecord(snapshot.variant);
  const variantName = snapshotText(variantRecord.name)?.trim();
  const rawAdjustment = variantRecord.price_adjustment;
  const adjustment =
    typeof rawAdjustment === "number" &&
    Number.isFinite(rawAdjustment) &&
    Math.abs(
      roundMoney(rawAdjustment, "item_snapshot.variant.price_adjustment") -
        rawAdjustment,
    ) <= 1e-9
      ? roundMoney(rawAdjustment, "item_snapshot.variant.price_adjustment")
      : null;
  const base = isValidMoney(snapshot.base_unit_price)
    ? snapshot.base_unit_price
    : undefined;
  // base + ajuste tem que fechar com o unit_price cobrado (variante
  // sem base nao tem como conferir, como na escrita); base sozinha
  // tem que ser o proprio unit_price.
  const baseProven =
    base !== undefined &&
    (variantName
      ? adjustment !== null &&
        roundMoney(base + adjustment, "item_snapshot.unit_price") ===
          charged.unitPrice
      : base === charged.unitPrice);
  const variant: ParsedOrderItemVariantSnapshot | null = variantName
    ? {
        variant_id: snapshotId(variantRecord.variant_id),
        name: variantName,
        price_adjustment: baseProven ? adjustment : null,
      }
    : null;

  let structuredItem: unknown = null;
  try {
    structuredItem = normalizeStructuredItem(
      snapshot.structured_item,
      charged,
      0,
    );
  } catch {
    // structured_item corrompido/divergente do cobrado: ausencia,
    // nunca detalhe de cozinha que nao fecha com o cobrado.
    structuredItem = null;
  }

  return {
    base_unit_price: baseProven ? base : undefined,
    image_url: snapshotText(snapshot.image_url),
    variant,
    addons,
    special_instructions: snapshotText(snapshot.special_instructions),
    description: snapshotText(snapshot.description),
    structured_item: structuredItem,
  };
}

export function parseOrderItem(
  row: Record<string, unknown>,
): OrderItemRecord {
  const quantity =
    typeof row.quantity === "string" && row.quantity.trim() !== ""
      ? Number(row.quantity)
      : row.quantity;
  if (
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 1_000
  ) {
    throw new Error("Pedido corrompido: item quantity invalida.");
  }
  const unitPrice = moneyValue(row.unit_price, "item unit_price");
  const addonsTotal = moneyValue(row.addons_total, "item addons_total");
  const lineTotal = moneyValue(row.line_total, "item line_total");
  if (
    lineTotal !== roundMoney(quantity * unitPrice + addonsTotal, "line_total")
  ) {
    throw new Error(
      "Pedido corrompido: item line_total divergente de quantity * unit_price + addons_total.",
    );
  }

  return {
    id: String(row.id),
    order_id: String(row.order_id),
    source_item_id: (row.source_item_id as string | null) ?? null,
    sku: (row.sku as string | null) ?? null,
    name: String(row.name),
    quantity,
    unit_price: unitPrice,
    addons_total: addonsTotal,
    line_total: lineTotal,
    notes: (row.notes as string | null) ?? null,
    item_snapshot: parseItemSnapshot(row.item_snapshot, {
      quantity,
      unitPrice,
      addonsTotal,
      lineTotal,
    }),
    metadata: asRecord(row.metadata),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

const LOGISTICS_VALUES = new Set<string>(Object.values(LOGISTICS_STATUS));
const FINANCIAL_VALUES = new Set<string>(Object.values(FINANCIAL_STATUS));

/** Fail-closed: pedido com status desconhecido nunca fica acionável/pago. */
export function normalizeLogisticsStatus(value: unknown): LogisticsStatus {
  return typeof value === "string" && LOGISTICS_VALUES.has(value)
    ? (value as LogisticsStatus)
    : LOGISTICS_STATUS.FAILED;
}
export function normalizeFinancialStatus(value: unknown): FinancialStatus {
  return typeof value === "string" && FINANCIAL_VALUES.has(value)
    ? (value as FinancialStatus)
    : FINANCIAL_STATUS.PENDING_PAYMENT;
}
function nullableLogistics(value: unknown): LogisticsStatus | null {
  return typeof value === "string" && LOGISTICS_VALUES.has(value)
    ? (value as LogisticsStatus) : null;
}
function nullableFinancial(value: unknown): FinancialStatus | null {
  return typeof value === "string" && FINANCIAL_VALUES.has(value)
    ? (value as FinancialStatus) : null;
}
function occurrenceField<T extends string>(value: unknown, values: Record<string, T>, fallback: T): T {
  return typeof value === "string" && Object.values(values).includes(value as T)
    ? (value as T) : fallback;
}

export function parseOrderRecord(
  row: Record<string, unknown>,
  items: OrderItemRecord[] = [],
): OrderRecord {
  const paymentMode = assertPaymentMode(row.payment_mode);
  const deliveryMode = assertDeliveryMode(row.delivery_mode);
  const breakdown = parseFinancialBreakdown(row);
  // Fail-closed (onda 10): com itens hidratados, items_total tem que
  // fechar com a soma dos line_total (legado pre-constraint NOT VALID).
  if (items.length > 0) {
    const itemsSum = roundMoney(
      items.reduce((sum, item) => sum + item.line_total, 0),
      "items_total",
    );
    if (itemsSum !== breakdown.items_total) {
      throw new Error(
        "Pedido corrompido: items_total divergente da soma dos line_total dos itens.",
      );
    }
  }
  const settlementContext = SettlementContextService.buildSettlementContext({
    payment_mode: paymentMode,
    delivery_mode: deliveryMode,
    breakdown,
  });

  return {
    id: String(row.id),
    customer_profile_id: String(row.customer_profile_id),
    merchant_profile_id: String(row.merchant_profile_id),
    courier_profile_id: (row.courier_profile_id as string | null) ?? null,
    source_context: asSourceContext(row),
    payment_mode: paymentMode,
    delivery_mode: deliveryMode,
    logistics_status: normalizeLogisticsStatus(row.logistics_status),
    financial_status: normalizeFinancialStatus(row.financial_status),
    financial_breakdown: breakdown,
    settlement_context: settlementContext,
    items,
    payment_method: (row.payment_method as string | null) ?? null,
    external_payment_reference:
      (row.external_payment_reference as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    proof_of_delivery: asProof(row.proof_of_delivery),
    failure_reason: (row.failure_reason as string | null) ?? null,
    accepted_at: (row.accepted_at as string | null) ?? null,
    preparing_at: (row.preparing_at as string | null) ?? null,
    ready_for_pickup_at: (row.ready_for_pickup_at as string | null) ?? null,
    picked_up_at: (row.picked_up_at as string | null) ?? null,
    delivered_at: (row.delivered_at as string | null) ?? null,
    canceled_at: (row.canceled_at as string | null) ?? null,
    failed_at: (row.failed_at as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function asTimelineEvent(row: Record<string, unknown>): OrderTimelineEvent {
  return {
    id: String(row.id),
    order_id: String(row.order_id),
    event_type: String(row.event_type),
    from_logistics_status:
      nullableLogistics(row.from_logistics_status),
    to_logistics_status:
      nullableLogistics(row.to_logistics_status),
    from_financial_status:
      nullableFinancial(row.from_financial_status),
    to_financial_status:
      nullableFinancial(row.to_financial_status),
    actor_profile_id: (row.actor_profile_id as string | null) ?? null,
    actor_role: (row.actor_role as OrderActorRole) ?? "system",
    reason: (row.reason as string | null) ?? null,
    metadata: asRecord(row.metadata),
    created_at: String(row.created_at),
  };
}

function asOccurrence(row: Record<string, unknown>): DeliveryOccurrence {
  return {
    id: String(row.id),
    order_id: String(row.order_id),
    occurrence_type: occurrenceField(row.occurrence_type, DELIVERY_OCCURRENCE_TYPE, DELIVERY_OCCURRENCE_TYPE.OTHER),
    severity: occurrenceField(row.severity, DELIVERY_OCCURRENCE_SEVERITY, DELIVERY_OCCURRENCE_SEVERITY.HIGH),
    // Fail-closed: ocorrência desconhecida fica aberta, exigindo atenção.
    status: occurrenceField(row.status, DELIVERY_OCCURRENCE_STATUS, DELIVERY_OCCURRENCE_STATUS.OPEN),
    description: String(row.description),
    reported_by_profile_id:
      (row.reported_by_profile_id as string | null) ?? null,
    resolution_notes: (row.resolution_notes as string | null) ?? null,
    metadata: asRecord(row.metadata),
    occurred_at: String(row.occurred_at),
    resolved_at: (row.resolved_at as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function toErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const code =
      "code" in error && typeof error.code === "string" ? error.code : null;
    const message =
      "message" in error && typeof error.message === "string"
        ? error.message
        : null;

    if (code === "PGRST203" && message?.includes("delivery_create_order")) {
      return "Checkout indisponivel temporariamente. A migracao mais recente de pedidos precisa ser aplicada no backend.";
    }

    if (message) return message;
  }
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Erro inesperado no modulo de pedidos/entregas.";
}

function normalizeRpcRow(
  data: unknown,
  rpcName: string,
): Record<string, unknown> {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw new Error(`Resposta invalida do RPC ${rpcName}.`);
  }
  return row as Record<string, unknown>;
}

/**
 * Escrita da prova (onda280): mesmo contrato estrito do
 * confirm_delivery — ao menos um campo provado, aparado e no teto.
 * Prova vazia nao vira `{ signed_at: agora }` inventado no cliente,
 * campo fora do contrato nao cruza e `signed_at` do cliente e
 * descartado (carimbo e do servidor; cliente nao forja nem reutiliza
 * o de outra entrega). Ausencia continua ausencia (markDelivered sem
 * prova), salvo attach, onde prova e obrigatoria.
 */
function normalizeProofInput(
  proof?: DeliveryProof | null,
  required = false,
): DeliveryProof | null {
  if (proof === undefined || proof === null) {
    if (required) {
      throw new Error(
        "Informe ao menos uma prova de entrega: foto, código ou observação.",
      );
    }
    return null;
  }
  if (typeof proof !== "object" || Array.isArray(proof)) {
    throw new Error(
      "Informe ao menos uma prova de entrega: foto, código ou observação.",
    );
  }
  const { signed_at: _clientSignedAt, ...rest } = proof;
  return sanitizeProofOfDelivery(rest);
}

function normalizeOrderItemsInput(
  items?: CreateOrderItemInput[],
): CreateOrderItemInput[] {
  return OrderDraftService.normalizeItems(items);
}

export class OrderDeliverySSOTService {
  private static assertCurrentDeliveryModeSupported(
    deliveryMode: OrderRecord["delivery_mode"],
  ): void {
    if (deliveryMode !== DELIVERY_MODE.MERCHANT_OWN_FLEET) {
      throw new Error(
        `delivery_mode=${deliveryMode} preparado no SSOT, mas ainda nao esta ativo na operacao atual.`,
      );
    }
  }

  private static assertFinancialStatusSupportedNow(
    financialStatus: FinancialStatus,
  ): void {
    const payoutStatuses: FinancialStatus[] = [
      FINANCIAL_STATUS.PAYOUT_PENDING,
      FINANCIAL_STATUS.PAYOUT_SENT,
      FINANCIAL_STATUS.PAYOUT_FAILED,
    ];

    if (payoutStatuses.includes(financialStatus)) {
      throw new Error(
        "Status de payout/split existe no SSOT, mas a execucao real de settlement ainda nao esta ativa.",
      );
    }
  }

  private static requireActorProfileId(actorProfileId?: string): string {
    if (!actorProfileId) {
      throw new Error(
        "actor_profile_id e obrigatorio para operacoes mutaveis do modulo delivery.",
      );
    }

    return actorProfileId;
  }

  private static async getOrderRow(
    orderId: string,
  ): Promise<Record<string, unknown>> {
    const { data, error } = await supabase
      .from(ORDER_TABLE)
      .select("*")
      .eq("id", orderId)
      .single();

    if (error) throw error;
    return (data ?? {}) as Record<string, unknown>;
  }

  // Pagina por range ate esgotar (ou ate `limit`): sem isto o teto do
  // PostgREST truncava a colecao em silencio e o chamador afirmava o
  // parcial como total. Erro em qualquer pagina propaga (nunca parcial).
  private static async fetchAllRows(
    buildPage: (
      offset: number,
      pageSize: number,
    ) => PromiseLike<{ data: unknown; error: unknown }>,
    limit?: number,
  ): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    for (;;) {
      const remaining =
        limit === undefined ? READ_PAGE_SIZE : limit - rows.length;
      if (remaining <= 0) return rows;
      const pageSize = Math.min(READ_PAGE_SIZE, remaining);
      const { data, error } = await buildPage(rows.length, pageSize);
      if (error) throw error;
      const page = (data ?? []) as Record<string, unknown>[];
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
  }

  private static async getOrderItems(
    orderId: string,
  ): Promise<OrderItemRecord[]> {
    const rows = await this.fetchAllRows((offset, pageSize) =>
      supabase
        .from(ORDER_ITEMS_TABLE)
        .select("*")
        .eq("order_id", orderId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + pageSize - 1),
    );
    return rows.map((row) => parseOrderItem(row));
  }

  private static async getOrderItemsByOrderIds(
    orderIds: string[],
  ): Promise<Map<string, OrderItemRecord[]>> {
    const itemsByOrderId = new Map<string, OrderItemRecord[]>();
    orderIds.forEach((orderId) => itemsByOrderId.set(orderId, []));
    if (!orderIds.length) return itemsByOrderId;

    for (
      let start = 0;
      start < orderIds.length;
      start += ORDER_ID_CHUNK_SIZE
    ) {
      const chunk = orderIds.slice(start, start + ORDER_ID_CHUNK_SIZE);
      const rows = await this.fetchAllRows((offset, pageSize) =>
        supabase
          .from(ORDER_ITEMS_TABLE)
          .select("*")
          .in("order_id", chunk)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + pageSize - 1),
      );
      rows.forEach((row) => {
        const item = parseOrderItem(row);
        const list = itemsByOrderId.get(item.order_id) ?? [];
        list.push(item);
        itemsByOrderId.set(item.order_id, list);
      });
    }

    return itemsByOrderId;
  }

  private static async hydrateOrderRecord(
    row: Record<string, unknown>,
  ): Promise<OrderRecord> {
    const orderId = String(row.id);
    const items = await this.getOrderItems(orderId);
    return parseOrderRecord(row, items);
  }

  private static async invokeOrderRpc(
    action: DeliveryRpcAction,
    args: Record<string, unknown>,
  ): Promise<OrderRecord> {
    const data = await DeliveryRpcService.invoke<unknown>(action, args);
    return this.hydrateOrderRecord(normalizeRpcRow(data, action));
  }

  private static async invokeOccurrenceRpc(
    action: DeliveryRpcAction,
    args: Record<string, unknown>,
  ): Promise<DeliveryOccurrence> {
    const data = await DeliveryRpcService.invoke<unknown>(action, args);
    return asOccurrence(normalizeRpcRow(data, action));
  }

  static async createOrder(
    input: CreateOrderInput,
  ): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      const paymentMode = input.payment_mode ?? PAYMENT_MODE.DIRECT_TO_MERCHANT;
      const deliveryMode =
        input.delivery_mode ?? DELIVERY_MODE.MERCHANT_OWN_FLEET;
      const sourceContext = OrderDraftService.normalizeSourceContext(
        input.source_context,
      );
      const items = normalizeOrderItemsInput(input.items);

      PaymentContextService.assertCurrentPaymentModeSupported(paymentMode);
      this.assertCurrentDeliveryModeSupported(deliveryMode);

      const breakdown = SettlementContextService.calculateFinancialBreakdown(
        input.financial,
      );
      OrderDraftService.assertItemsTotalMatchesFinancial(
        items,
        breakdown.items_total,
      );
      const initialFinancialStatus =
        PaymentContextService.resolveInitialFinancialStatus(
          paymentMode,
          input.initial_financial_status,
        );

      this.assertFinancialStatusSupportedNow(initialFinancialStatus);

      const order = await this.invokeOrderRpc(DELIVERY_ACTIONS.CREATE_ORDER, {
        customerProfileId: input.customer_profile_id,
        merchantProfileId: input.merchant_profile_id,
        courierProfileId: input.courier_profile_id ?? null,
        paymentMode,
        deliveryMode,
        financialStatus: initialFinancialStatus,
        itemsTotal: breakdown.items_total,
        deliveryFee: breakdown.delivery_fee,
        discountTotal: breakdown.discount_total,
        orderTotal: breakdown.order_total,
        platformFeeAmount: breakdown.platform_fee_amount,
        merchantNetAmount: breakdown.merchant_net_amount,
        courierAmount: breakdown.courier_amount,
        sourceType: sourceContext.source_type,
        sourceId: sourceContext.source_id ?? null,
        sourceReference: sourceContext.source_reference ?? null,
        sourceMetadata: sourceContext.source_metadata ?? {},
        orderItems: items,
        paymentMethod: input.payment_method ?? null,
        externalPaymentReference: input.external_payment_reference ?? null,
        notes: input.notes ?? null,
        actorProfileId,
      });

      return { success: true, data: order };
    } catch (error) {
      logger.error("OrderDeliverySSOTService.createOrder", error as Error, {
        customer_profile_id: input.customer_profile_id,
        merchant_profile_id: input.merchant_profile_id,
        source_type: input.source_context?.source_type ?? "manual",
      });
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async getOrderById(
    orderId: string,
  ): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const row = await this.getOrderRow(orderId);
      return { success: true, data: await this.hydrateOrderRecord(row) };
    } catch (error) {
      logger.error("OrderDeliverySSOTService.getOrderById", error as Error, {
        orderId,
      });
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async listOrdersBySource(
    sourceType: OrderSourceContext["source_type"],
    sourceId: string,
    filters?: {
      logistics_status?: LogisticsStatus;
      date_from?: string;
      date_to?: string;
      limit?: number;
    },
  ): Promise<OrderOperationResult<OrderRecord[]>> {
    try {
      // limit invalido (0/negativo/NaN/fracionario) nao pode virar
      // "sem limite" em silencio: fail-closed.
      if (
        filters?.limit !== undefined &&
        (!Number.isInteger(filters.limit) || filters.limit <= 0)
      ) {
        throw new Error("limit invalido para listagem de pedidos.");
      }

      const rows = await this.fetchAllRows((offset, pageSize) => {
        let query = supabase
          .from(ORDER_TABLE)
          .select("*")
          .eq("source_type", sourceType)
          .eq("source_id", sourceId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false });

        if (filters?.logistics_status) {
          query = query.eq("logistics_status", filters.logistics_status);
        }

        if (filters?.date_from) {
          query = query.gte("created_at", filters.date_from);
        }

        if (filters?.date_to) {
          query = query.lte("created_at", filters.date_to);
        }

        return query.range(offset, offset + pageSize - 1);
      }, filters?.limit);
      const orderIds = rows.map((row) => String(row.id));
      const itemsByOrderId = await this.getOrderItemsByOrderIds(orderIds);
      const orders = rows.map((row) =>
        parseOrderRecord(row, itemsByOrderId.get(String(row.id)) ?? []),
      );

      return { success: true, data: orders };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.listOrdersBySource",
        error as Error,
        {
          sourceType,
          sourceId,
        },
      );
      return { success: false, error: toErrorMessage(error) };
    }
  }
  static async transitionLogisticsStatus(
    input: TransitionLogisticsStatusInput,
  ): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      const order = await this.invokeOrderRpc(
        DELIVERY_ACTIONS.TRANSITION_LOGISTICS_STATUS,
        {
          orderId: input.order_id,
          toStatus: input.to_status,
          actorProfileId,
          reason: input.reason ?? null,
          metadata: input.metadata ?? {},
        },
      );

      return { success: true, data: order };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.transitionLogisticsStatus",
        error as Error,
        { order_id: input.order_id, to_status: input.to_status },
      );
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async acceptOrder(
    orderId: string,
    actorProfileId?: string,
  ): Promise<OrderOperationResult<OrderRecord>> {
    return this.transitionLogisticsStatus({
      order_id: orderId,
      to_status: LOGISTICS_STATUS.ACCEPTED,
      actor_profile_id: this.requireActorProfileId(actorProfileId),
      reason: "Pedido aceito pela empresa",
    });
  }

  static async startPreparing(
    orderId: string,
    actorProfileId?: string,
  ): Promise<OrderOperationResult<OrderRecord>> {
    return this.transitionLogisticsStatus({
      order_id: orderId,
      to_status: LOGISTICS_STATUS.PREPARING,
      actor_profile_id: this.requireActorProfileId(actorProfileId),
      reason: "Pedido em preparo",
    });
  }

  static async markReadyForPickup(
    orderId: string,
    actorProfileId?: string,
  ): Promise<OrderOperationResult<OrderRecord>> {
    return this.transitionLogisticsStatus({
      order_id: orderId,
      to_status: LOGISTICS_STATUS.READY_FOR_PICKUP,
      actor_profile_id: this.requireActorProfileId(actorProfileId),
      reason: "Pedido pronto para retirada",
    });
  }

  static async markPickedUp(params: {
    order_id: string;
    courier_profile_id?: string;
    actor_profile_id?: string;
    reason?: string;
  }): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const actorProfileId = this.requireActorProfileId(
        params.actor_profile_id,
      );
      const order = await this.invokeOrderRpc(DELIVERY_ACTIONS.MARK_PICKED_UP, {
        orderId: params.order_id,
        actorProfileId,
        courierProfileId: params.courier_profile_id ?? null,
        reason: params.reason ?? null,
      });

      return { success: true, data: order };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.markPickedUp",
        error as Error,
        params,
      );
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async attachDeliveryProof(
    input: AttachDeliveryProofInput,
  ): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      const order = await this.invokeOrderRpc(
        DELIVERY_ACTIONS.ATTACH_DELIVERY_PROOF,
        {
          orderId: input.order_id,
          actorProfileId,
          proof: normalizeProofInput(input.proof, true),
        },
      );

      return { success: true, data: order };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.attachDeliveryProof",
        error as Error,
        {
          order_id: input.order_id,
        },
      );
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async markDelivered(input: {
    order_id: string;
    proof?: DeliveryProof;
    actor_profile_id?: string;
    reason?: string;
  }): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      const order = await this.invokeOrderRpc(DELIVERY_ACTIONS.MARK_DELIVERED, {
        orderId: input.order_id,
        actorProfileId,
        reason: input.reason ?? null,
        proof: normalizeProofInput(input.proof),
      });

      return { success: true, data: order };
    } catch (error) {
      logger.error("OrderDeliverySSOTService.markDelivered", error as Error, {
        order_id: input.order_id,
      });
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async cancelOrder(input: {
    order_id: string;
    actor_profile_id?: string;
    reason?: string;
    reason_code?: string;
  }): Promise<OrderOperationResult<OrderRecord>> {
    return this.transitionLogisticsStatus({
      order_id: input.order_id,
      to_status: LOGISTICS_STATUS.CANCELED,
      actor_profile_id: this.requireActorProfileId(input.actor_profile_id),
      reason: input.reason ?? "Pedido cancelado",
      metadata: input.reason_code
        ? { cancellation_reason_code: input.reason_code }
        : {},
    });
  }

  static async failOrder(input: {
    order_id: string;
    actor_profile_id?: string;
    reason?: string;
  }): Promise<OrderOperationResult<OrderRecord>> {
    return this.transitionLogisticsStatus({
      order_id: input.order_id,
      to_status: LOGISTICS_STATUS.FAILED,
      actor_profile_id: this.requireActorProfileId(input.actor_profile_id),
      reason: input.reason ?? "Falha operacional na entrega",
    });
  }

  static async transitionFinancialStatus(
    input: TransitionFinancialStatusInput,
  ): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      this.assertFinancialStatusSupportedNow(input.to_status);

      const order = await this.invokeOrderRpc(
        DELIVERY_ACTIONS.TRANSITION_FINANCIAL_STATUS,
        {
          orderId: input.order_id,
          toStatus: input.to_status,
          actorProfileId,
          reason: input.reason ?? null,
          metadata: input.metadata ?? {},
        },
      );

      return { success: true, data: order };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.transitionFinancialStatus",
        error as Error,
        { order_id: input.order_id, to_status: input.to_status },
      );
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async updateOrderNotes(
    input: UpdateOrderNotesInput,
  ): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      const normalizedNotes = input.notes.trim();
      if (!normalizedNotes) {
        throw new Error(
          "notes e obrigatorio para atualizar observacoes do pedido.",
        );
      }

      const order = await this.invokeOrderRpc(
        DELIVERY_ACTIONS.UPDATE_ORDER_NOTES,
        {
          orderId: input.order_id,
          notes: normalizedNotes,
          actorProfileId,
          metadata: input.metadata ?? {},
        },
      );

      return { success: true, data: order };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.updateOrderNotes",
        error as Error,
        {
          order_id: input.order_id,
        },
      );

      const message = getErrorDetails(error).message || toErrorMessage(error);
      if (
        message.includes("Could not find the function") ||
        message.includes("does not exist")
      ) {
        return {
          success: false,
          error:
            "RPC canonico delivery_update_order_notes ainda nao disponivel no backend. Atualizacao de notas permanece bloqueada por compliance SSOT.",
        };
      }

      return { success: false, error: message };
    }
  }

  static async updateOrderSourceMetadata(input: {
    order_id: string;
    actor_profile_id?: string;
    metadata_patch: Record<string, unknown>;
  }): Promise<OrderOperationResult<OrderRecord>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      const order = await this.invokeOrderRpc(
        DELIVERY_ACTIONS.UPDATE_ORDER_SOURCE_METADATA,
        {
          orderId: input.order_id,
          actorProfileId,
          metadataPatch: input.metadata_patch ?? {},
        },
      );

      return { success: true, data: order };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.updateOrderSourceMetadata",
        error as Error,
        {
          order_id: input.order_id,
        },
      );

      const message = getErrorDetails(error).message || toErrorMessage(error);

      if (
        message.includes("Could not find the function") ||
        message.includes("does not exist")
      ) {
        return {
          success: false,
          error:
            "RPC canonico delivery_update_order_source_metadata ainda nao disponivel no backend.",
        };
      }

      return { success: false, error: message };
    }
  }

  static async reportDeliveryOccurrence(
    input: ReportDeliveryOccurrenceInput,
  ): Promise<OrderOperationResult<DeliveryOccurrence>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      const occurrence = await this.invokeOccurrenceRpc(
        DELIVERY_ACTIONS.REPORT_OCCURRENCE,
        {
          orderId: input.order_id,
          occurrenceType: input.occurrence_type,
          description: input.description,
          actorProfileId,
          severity: (input.severity ?? "medium") as DeliveryOccurrenceSeverity,
          metadata: input.metadata ?? {},
        },
      );

      return { success: true, data: occurrence };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.reportDeliveryOccurrence",
        error as Error,
        {
          order_id: input.order_id,
        },
      );
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async resolveDeliveryOccurrence(
    input: ResolveDeliveryOccurrenceInput,
  ): Promise<OrderOperationResult<DeliveryOccurrence>> {
    try {
      const actorProfileId = this.requireActorProfileId(input.actor_profile_id);
      const occurrence = await this.invokeOccurrenceRpc(
        DELIVERY_ACTIONS.RESOLVE_OCCURRENCE,
        {
          orderId: input.order_id,
          occurrenceId: input.occurrence_id,
          actorProfileId,
          resolutionNotes: input.resolution_notes,
        },
      );

      return { success: true, data: occurrence };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.resolveDeliveryOccurrence",
        error as Error,
        { occurrence_id: input.occurrence_id, order_id: input.order_id },
      );
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async listTimeline(
    orderId: string,
  ): Promise<OrderOperationResult<OrderTimelineEvent[]>> {
    try {
      const rows = await this.fetchAllRows((offset, pageSize) =>
        supabase
          .from(ORDER_TIMELINE_TABLE)
          .select("*")
          .eq("order_id", orderId)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + pageSize - 1),
      );

      const timeline = rows.map((row) => asTimelineEvent(row));

      return { success: true, data: timeline };
    } catch (error) {
      logger.error("OrderDeliverySSOTService.listTimeline", error as Error, {
        orderId,
      });
      return { success: false, error: toErrorMessage(error) };
    }
  }

  static async listDeliveryOccurrences(
    orderId: string,
  ): Promise<OrderOperationResult<DeliveryOccurrence[]>> {
    try {
      const rows = await this.fetchAllRows((offset, pageSize) =>
        supabase
          .from(DELIVERY_OCCURRENCES_TABLE)
          .select("*")
          .eq("order_id", orderId)
          .order("occurred_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + pageSize - 1),
      );

      const occurrences = rows.map((row) => asOccurrence(row));

      return { success: true, data: occurrences };
    } catch (error) {
      logger.error(
        "OrderDeliverySSOTService.listDeliveryOccurrences",
        error as Error,
        {
          orderId,
        },
      );
      return { success: false, error: toErrorMessage(error) };
    }
  }
}
