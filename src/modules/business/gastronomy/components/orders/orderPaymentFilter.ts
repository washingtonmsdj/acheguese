import type { Order } from "@/modules/business/gastronomy/services/OrderService";

export type OrderPaymentFilter = "all" | "pending_payment" | "paid";

/**
 * Juiz único do filtro de pagamento da lista de pedidos da loja.
 *
 * Semântica do SSOT financeiro: pix/link nascem `pending_payment`;
 * dinheiro/cartão direto com a loja nascem `not_applicable` e só são
 * pagos na entrega/retirada — antes da entrega são valor a receber,
 * não "não aplicável". Cancelado não deve nada; entregue em dinheiro
 * não fica pendente para sempre (não há confirmação posterior no
 * fluxo direto). Status financeiro desconhecido/reembolsado não é
 * afirmado nem pendente nem pago (fail-closed).
 */
export function matchesOrderPaymentFilter(
  order: Pick<Order, "status" | "payment_status">,
  filter: OrderPaymentFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "paid") return order.payment_status === "paid";

  if (order.status === "cancelled") return false;
  if (order.payment_status === "pending_payment") return true;
  return (
    order.payment_status === "not_applicable" &&
    order.status !== "delivered" &&
    order.status !== "completed"
  );
}
