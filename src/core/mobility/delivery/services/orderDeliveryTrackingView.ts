/**
 * Visao de tracking pedido<->entrega (gastronomia e empresa).
 *
 * A leitura (OrderDeliveryLinkReadService) ja aceita as origens do
 * vinculo (gastronomy + business, ver orderDeliveryLinkSource.ts),
 * mas a tela de acompanhamento so reagia a realtime de gastronomia e
 * nao existia visao de tracking pro pedido da empresa. Este modulo e o
 * puro compartilhado das duas telas:
 *
 * - isOrderTrackingRealtimeMatch: decide se um payload realtime de
 *   ride_requests pertence ao pedido acompanhado. Fail-closed: so
 *   casa quando source_id === orderId E source_type e origem do
 *   vinculo (gastronomy/business) NA MESMA linha do payload.
 *   passenger/service/legado sujo nunca invalidam a tela.
 * - resolveOrderDeliveryTrackingView: monta o view model honesto da
 *   entrega. Status fora do contrato nao ganha rotulo inventado,
 *   preco sujo (negativo/NaN) vira ausencia, nunca um valor exibido.
 *   Linha que nao e entrega motoboy nao vira visao (onda entregas-10):
 *   a leitura do vinculo filtra o modo na fronteira, e esta visao —
 *   fronteira de exibicao das duas telas — recusa o resto.
 */

import {
  isClosedRideStatus,
  isOpenRideStatus,
} from "@/core/mobility/core/RideLifecycleStatus";
import { isOrderDeliveryLinkSourceType } from "./orderDeliveryLinkSource";
import type { OrderDeliveryLinkRide } from "./OrderDeliveryLinkReadService";
import { parseFareMoney } from "../../services/fareMoney";
import { isDeliveryProofAssertable } from "../proof-of-delivery/deliveryProofPolicy";

export interface OrderTrackingRealtimeRow {
  source_id?: unknown;
  source_type?: unknown;
}

export interface OrderTrackingRealtimePayload {
  new?: OrderTrackingRealtimeRow | null;
  old?: OrderTrackingRealtimeRow | null;
}

function rowMatchesOrder(
  row: OrderTrackingRealtimeRow | null | undefined,
  orderId: string,
): boolean {
  if (!row || typeof row !== "object") return false;
  return (
    typeof row.source_id === "string" &&
    row.source_id === orderId &&
    isOrderDeliveryLinkSourceType(row.source_type)
  );
}

export function isOrderTrackingRealtimeMatch(
  payload: OrderTrackingRealtimePayload | null | undefined,
  orderId: string,
): boolean {
  if (!payload || !orderId) return false;
  return (
    rowMatchesOrder(payload.new, orderId) ||
    rowMatchesOrder(payload.old, orderId)
  );
}

export const ORDER_DELIVERY_TRACKING_STATUS_LABELS: Record<string, string> = {
  requested: "Buscando motoboy",
  searching_driver: "Buscando motoboy",
  driver_assigned: "Motoboy definido",
  driver_accepted: "Motoboy confirmou a entrega",
  driver_arriving: "Motoboy a caminho da coleta",
  driver_on_the_way: "Motoboy a caminho da coleta",
  driver_arrived: "Motoboy chegou para a coleta",
  pickup_confirmed: "Pedido coletado",
  in_delivery: "Entrega a caminho",
  delivered: "Entrega concluída",
  completed: "Entrega concluída",
  cancelled: "Entrega cancelada",
  cancelled_by_driver: "Entrega cancelada pelo motoboy",
  cancelled_by_passenger: "Entrega cancelada",
  failed: "Falha na entrega",
};

export const ORDER_DELIVERY_TRACKING_UNKNOWN_STATUS_LABEL =
  "Status da entrega indisponível";

export interface OrderDeliveryTrackingView {
  status: string | null;
  statusLabel: string;
  statusKnown: boolean;
  isActive: boolean;
  isClosed: boolean;
  /** Entregue (delivered/completed); delivered ainda nao e estado
   * final da maquina (pode ir a completed), mas pra tela e fim feliz. */
  isDelivered: boolean;
  hasDriver: boolean;
  origin: string | null;
  destination: string | null;
  /** Preco valido em reais (final tem prioridade); sujo vira null. */
  price: number | null;
  hasProofOfDelivery: boolean;
  createdAt: string | null;
}

function cleanText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function resolveOrderDeliveryTrackingView(
  ride: OrderDeliveryLinkRide | null | undefined,
): OrderDeliveryTrackingView | null {
  if (!ride) return null;
  // So entrega motoboy vinculada e entrega do pedido; corrida de
  // passageiro com a origem do vinculo nao ganha tela de entrega.
  if (ride.ride_mode !== "motoboy") return null;

  const status = cleanText(ride.status);
  const statusLabel =
    status !== null && status in ORDER_DELIVERY_TRACKING_STATUS_LABELS
      ? ORDER_DELIVERY_TRACKING_STATUS_LABELS[status]
      : ORDER_DELIVERY_TRACKING_UNKNOWN_STATUS_LABEL;

  return {
    status,
    statusLabel,
    statusKnown: status !== null && status in ORDER_DELIVERY_TRACKING_STATUS_LABELS,
    isActive: isOpenRideStatus(status),
    isClosed: isClosedRideStatus(status),
    isDelivered: status === "delivered" || status === "completed",
    hasDriver: Boolean(cleanText(ride.driver_profile_id)),
    origin: cleanText(ride.origin),
    destination: cleanText(ride.destination),
    // SSOT fareMoney: >2 casas tambem e preco sujo, nao exibicao.
    price: parseFareMoney(ride.final_price) ?? parseFareMoney(ride.suggested_price),
    // Prova so afirmavel em delivered/completed com campo provado;
    // presenca bruta ({} / signed_at / pre-entrega) nao e comprovante.
    hasProofOfDelivery: isDeliveryProofAssertable(status, ride.proof_of_delivery),
    createdAt: cleanText(ride.created_at),
  };
}
