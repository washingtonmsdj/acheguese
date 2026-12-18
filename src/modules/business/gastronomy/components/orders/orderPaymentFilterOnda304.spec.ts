import { describe, expect, it } from "vitest";

import { matchesOrderPaymentFilter } from "./orderPaymentFilter";

/**
 * Onda 304A — filtro "Pagamento pendente" da OrdersPage.
 * Dinheiro/cartão na entrega nascem `not_applicable` (adapter) e só são
 * pagos na entrega/retirada: filtrar só `pending_payment` escondia esses
 * pedidos a receber da loja. Cancelado não é pendente; entregue em
 * dinheiro não fica pendente para sempre; status desconhecido não é
 * afirmado nem pendente nem pago.
 */
describe("matchesOrderPaymentFilter (onda 304A)", () => {
  it("dinheiro/cartão a receber entra em pagamento pendente", () => {
    expect(
      matchesOrderPaymentFilter(
        { status: "preparing", payment_status: "not_applicable" },
        "pending_payment",
      ),
    ).toBe(true);
    expect(
      matchesOrderPaymentFilter(
        { status: "out_for_delivery", payment_status: "not_applicable" },
        "pending_payment",
      ),
    ).toBe(true);
    expect(
      matchesOrderPaymentFilter(
        { status: "ready", payment_status: "not_applicable" },
        "pending_payment",
      ),
    ).toBe(true);
  });

  it("pix/link pendente entra mesmo já entregue (ainda devido)", () => {
    expect(
      matchesOrderPaymentFilter(
        { status: "delivered", payment_status: "pending_payment" },
        "pending_payment",
      ),
    ).toBe(true);
  });

  it("cancelado nunca é pagamento pendente", () => {
    expect(
      matchesOrderPaymentFilter(
        { status: "cancelled", payment_status: "pending_payment" },
        "pending_payment",
      ),
    ).toBe(false);
    expect(
      matchesOrderPaymentFilter(
        { status: "cancelled", payment_status: "not_applicable" },
        "pending_payment",
      ),
    ).toBe(false);
  });

  it("dinheiro já entregue/concluído não fica pendente para sempre", () => {
    expect(
      matchesOrderPaymentFilter(
        { status: "delivered", payment_status: "not_applicable" },
        "pending_payment",
      ),
    ).toBe(false);
    expect(
      matchesOrderPaymentFilter(
        { status: "completed", payment_status: "not_applicable" },
        "pending_payment",
      ),
    ).toBe(false);
  });

  it("confirmado só com paid; reembolsado/desconhecido não é afirmado", () => {
    expect(
      matchesOrderPaymentFilter(
        { status: "delivered", payment_status: "paid" },
        "paid",
      ),
    ).toBe(true);
    for (const payment_status of [
      "pending_payment",
      "not_applicable",
      "refunded",
      "partially_refunded",
      "desconhecido",
    ]) {
      expect(
        matchesOrderPaymentFilter({ status: "preparing", payment_status }, "paid"),
      ).toBe(false);
    }
    expect(
      matchesOrderPaymentFilter(
        { status: "preparing", payment_status: "refunded" },
        "pending_payment",
      ),
    ).toBe(false);
    expect(
      matchesOrderPaymentFilter(
        { status: "preparing", payment_status: "desconhecido" },
        "pending_payment",
      ),
    ).toBe(false);
  });

  it("todos mostra qualquer pedido", () => {
    expect(
      matchesOrderPaymentFilter(
        { status: "cancelled", payment_status: "refunded" },
        "all",
      ),
    ).toBe(true);
  });
});
