/**
 * Apresentação do pagamento do pedido nos detalhes da loja.
 *
 * `not_applicable` é pagamento direto com a loja (dinheiro/cartão na
 * entrega/retirada): antes da entrega é valor a receber, nunca "não
 * aplicável" nem pago sem prova. Status financeiro fora do SSOT
 * (FINANCIAL_STATUS) não vaza código cru nem vira sucesso.
 */

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending_payment: "Pendente",
  paid: "Pago",
  refunded: "Reembolsado",
  partially_refunded: "Parcialmente reembolsado",
  payout_pending: "Repasse pendente",
  payout_sent: "Repasse enviado",
  payout_failed: "Repasse falhou",
};

export function resolveOrderPaymentStatusLabel(
  paymentStatus: string | null | undefined,
  orderStatus?: string | null,
): string {
  if (paymentStatus === "not_applicable") {
    if (orderStatus === "cancelled") {
      return "Pagamento direto à loja (pedido cancelado)";
    }
    if (orderStatus === "delivered" || orderStatus === "completed") {
      return "Pagamento direto à loja (sem confirmação no sistema)";
    }
    return "A receber direto do cliente";
  }
  if (paymentStatus && PAYMENT_STATUS_LABELS[paymentStatus]) {
    return PAYMENT_STATUS_LABELS[paymentStatus];
  }
  return "Status financeiro não reconhecido";
}

export function resolveOrderPaymentOperationalHint(
  paymentMethod: string | null | undefined,
  paymentStatus: string | null | undefined,
): string {
  if (paymentStatus === "paid") {
    return "Pagamento confirmado no sistema.";
  }
  if (paymentStatus === "refunded" || paymentStatus === "partially_refunded") {
    return "Confira o reembolso antes de qualquer nova cobrança ao cliente.";
  }
  switch (paymentMethod) {
    case "payment_link":
      return "Envie o link ao cliente e confirme manualmente o recebimento antes de liberar entrega.";
    case "pix":
      return "Confirme o recebimento do PIX antes de liberar o pedido para expedição.";
    case "cash":
      return "Cobrar do cliente na entrega/retirada e validar o troco quando informado nas observações do pedido.";
    case "card_on_delivery":
      return "Cobrar do cliente na entrega/retirada e garantir disponibilidade de maquineta nesse momento.";
    default:
      return "Método de pagamento não informado ou não reconhecido — confirme como o cliente vai pagar antes de liberar o pedido.";
  }
}
