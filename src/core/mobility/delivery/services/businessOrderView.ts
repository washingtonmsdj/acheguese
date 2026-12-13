/**
 * Visao da tela de pedidos da empresa (source_type = "business").
 *
 * A leitura SSOT (OrderDeliverySSOTService.listOrdersBySource) ja
 * normaliza status fora do contrato (logistica desconhecida -> failed,
 * financeiro desconhecido -> pending_payment), mas a tela nao confia
 * cegamente: este puro monta o item de lista/detalhe com rotulos PT,
 * total saneado (negativo/NaN vira ausencia, nunca valor exibido) e
 * classificacao aberto/concluido derivada do status logistico.
 */

import { LOGISTICS_STATUS, type LogisticsStatus } from "../logistics/types";
import { FINANCIAL_STATUS, type FinancialStatus } from "../payment-context/types";
import type { OrderRecord } from "../order/types";

export const BUSINESS_ORDER_LOGISTICS_LABELS: Record<LogisticsStatus, string> = {
  [LOGISTICS_STATUS.PENDING]: "Aguardando confirmação",
  [LOGISTICS_STATUS.ACCEPTED]: "Pedido aceito",
  [LOGISTICS_STATUS.PREPARING]: "Em preparo",
  [LOGISTICS_STATUS.READY_FOR_PICKUP]: "Pronto para coleta",
  [LOGISTICS_STATUS.PICKED_UP]: "Coletado pelo motoboy",
  [LOGISTICS_STATUS.DELIVERED]: "Entregue",
  [LOGISTICS_STATUS.CANCELED]: "Cancelado",
  [LOGISTICS_STATUS.FAILED]: "Falhou",
};

export const BUSINESS_ORDER_FINANCIAL_LABELS: Record<FinancialStatus, string> = {
  [FINANCIAL_STATUS.NOT_APPLICABLE]: "Sem pagamento online",
  [FINANCIAL_STATUS.PENDING_PAYMENT]: "Pagamento pendente",
  [FINANCIAL_STATUS.PAID]: "Pago",
  [FINANCIAL_STATUS.REFUNDED]: "Reembolsado",
  [FINANCIAL_STATUS.PARTIALLY_REFUNDED]: "Reembolso parcial",
  [FINANCIAL_STATUS.PAYOUT_PENDING]: "Repasse pendente",
  [FINANCIAL_STATUS.PAYOUT_SENT]: "Repasse enviado",
  [FINANCIAL_STATUS.PAYOUT_FAILED]: "Repasse falhou",
};

const CLOSED_LOGISTICS: ReadonlySet<string> = new Set([
  LOGISTICS_STATUS.DELIVERED,
  LOGISTICS_STATUS.CANCELED,
  LOGISTICS_STATUS.FAILED,
]);

export function isOpenBusinessOrderStatus(status: string): boolean {
  return !CLOSED_LOGISTICS.has(status);
}

function sanitizeMoney(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export interface BusinessOrderListItem {
  id: string;
  shortId: string;
  createdAt: string;
  logisticsStatus: LogisticsStatus;
  logisticsLabel: string;
  financialStatus: FinancialStatus;
  financialLabel: string;
  /** Total do pedido em reais; null quando o valor gravado e sujo. */
  total: number | null;
  itemCount: number;
  isOpen: boolean;
  isDelivered: boolean;
}

export function resolveBusinessOrderListItem(
  order: OrderRecord,
): BusinessOrderListItem {
  const logisticsStatus = order.logistics_status;
  return {
    id: order.id,
    shortId: order.id.slice(0, 8),
    createdAt: order.created_at,
    logisticsStatus,
    logisticsLabel:
      BUSINESS_ORDER_LOGISTICS_LABELS[logisticsStatus] ?? "Status indisponível",
    financialStatus: order.financial_status,
    financialLabel:
      BUSINESS_ORDER_FINANCIAL_LABELS[order.financial_status] ??
      "Pagamento pendente",
    total: sanitizeMoney(order.financial_breakdown?.order_total),
    itemCount: Array.isArray(order.items) ? order.items.length : 0,
    isOpen: isOpenBusinessOrderStatus(logisticsStatus),
    isDelivered: logisticsStatus === LOGISTICS_STATUS.DELIVERED,
  };
}

export type BusinessOrderFilter = "all" | "open" | "done";

export function filterBusinessOrders(
  items: BusinessOrderListItem[],
  filter: BusinessOrderFilter,
): BusinessOrderListItem[] {
  if (filter === "open") return items.filter((item) => item.isOpen);
  if (filter === "done") return items.filter((item) => !item.isOpen);
  return items;
}
