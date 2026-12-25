import { describe, expect, it } from "vitest";
import {
  resolveOrderPaymentOperationalHint,
  resolveOrderPaymentStatusLabel,
} from "./orderPaymentPresentation";

describe("orderPaymentPresentation (onda 305A)", () => {
  it("not_applicable antes da entrega é valor a receber, nunca 'Não aplicável'", () => {
    for (const status of ["pending", "confirmed", "preparing", "ready", "out_for_delivery"]) {
      expect(resolveOrderPaymentStatusLabel("not_applicable", status)).toBe(
        "A receber direto do cliente",
      );
    }
  });

  it("not_applicable entregue/cancelado não afirma pago nem a receber", () => {
    expect(resolveOrderPaymentStatusLabel("not_applicable", "delivered")).toBe(
      "Pagamento direto à loja (sem confirmação no sistema)",
    );
    expect(resolveOrderPaymentStatusLabel("not_applicable", "completed")).toBe(
      "Pagamento direto à loja (sem confirmação no sistema)",
    );
    expect(resolveOrderPaymentStatusLabel("not_applicable", "cancelled")).toBe(
      "Pagamento direto à loja (pedido cancelado)",
    );
  });

  it("status do SSOT financeiro têm rótulo; desconhecido não vaza código cru", () => {
    expect(resolveOrderPaymentStatusLabel("pending_payment")).toBe("Pendente");
    expect(resolveOrderPaymentStatusLabel("paid")).toBe("Pago");
    expect(resolveOrderPaymentStatusLabel("refunded")).toBe("Reembolsado");
    expect(resolveOrderPaymentStatusLabel("partially_refunded")).toBe(
      "Parcialmente reembolsado",
    );
    expect(resolveOrderPaymentStatusLabel("payout_pending")).toBe("Repasse pendente");
    expect(resolveOrderPaymentStatusLabel("payout_sent")).toBe("Repasse enviado");
    expect(resolveOrderPaymentStatusLabel("payout_failed")).toBe("Repasse falhou");
    expect(resolveOrderPaymentStatusLabel("qualquer_coisa")).toBe(
      "Status financeiro não reconhecido",
    );
    expect(resolveOrderPaymentStatusLabel(null)).toBe(
      "Status financeiro não reconhecido",
    );
    expect(resolveOrderPaymentStatusLabel("")).toBe(
      "Status financeiro não reconhecido",
    );
  });

  it("hint nunca afirma pagamento realizado sem prova (método ausente/desconhecido/online)", () => {
    for (const method of [null, "", "online", "debit_card", "credit_card", "boleto"]) {
      const hint = resolveOrderPaymentOperationalHint(method, "not_applicable");
      expect(hint).not.toContain("Pagamento realizado");
      expect(hint).not.toContain("confirmado no sistema");
    }
    expect(resolveOrderPaymentOperationalHint(null, "not_applicable")).toContain(
      "Método de pagamento não informado",
    );
  });

  it("hint de dinheiro/cartão manda cobrar na entrega/retirada", () => {
    expect(resolveOrderPaymentOperationalHint("cash", "not_applicable")).toContain(
      "Cobrar do cliente na entrega/retirada",
    );
    expect(
      resolveOrderPaymentOperationalHint("card_on_delivery", "not_applicable"),
    ).toContain("maquineta");
  });

  it("hint com pago provado afirma confirmação e não manda cobrar de novo", () => {
    for (const method of ["pix", "payment_link", "cash", null]) {
      const hint = resolveOrderPaymentOperationalHint(method, "paid");
      expect(hint).toBe("Pagamento confirmado no sistema.");
    }
  });

  it("hint pix/link pendente mantém a conferência antes de liberar", () => {
    expect(resolveOrderPaymentOperationalHint("pix", "pending_payment")).toContain(
      "Confirme o recebimento do PIX",
    );
    expect(
      resolveOrderPaymentOperationalHint("payment_link", "pending_payment"),
    ).toContain("confirme manualmente o recebimento");
  });
});
