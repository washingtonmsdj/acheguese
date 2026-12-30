import { describe, expect, it } from "vitest";
import {
  deliveryAuditStatusPresentation,
  formatDeliveryAuditDate,
  resolveDeliveryAuditView,
} from "./AdminNotificationsDeliveryAudit.model";

describe("onda333 admin-painel: auditoria de entrega honesta", () => {
  it("so sent/delivered e sucesso; failed/bounced e falha", () => {
    expect(deliveryAuditStatusPresentation("sent").kind).toBe("success");
    expect(deliveryAuditStatusPresentation("delivered").kind).toBe("success");
    expect(deliveryAuditStatusPresentation("failed").kind).toBe("failure");
    expect(deliveryAuditStatusPresentation("bounced").kind).toBe("failure");
  });

  it("unknown/ausente/fora do contrato nunca vira sucesso verde", () => {
    // O servico grava "unknown" quando o status vem ausente.
    expect(deliveryAuditStatusPresentation("unknown")).toEqual({
      kind: "unknown",
      label: "status desconhecido",
    });
    expect(deliveryAuditStatusPresentation("").kind).toBe("unknown");
    expect(deliveryAuditStatusPresentation(null).kind).toBe("unknown");
    expect(deliveryAuditStatusPresentation(undefined).kind).toBe("unknown");
    expect(deliveryAuditStatusPresentation("queued")).toEqual({
      kind: "unknown",
      label: "queued",
    });
    expect(deliveryAuditStatusPresentation(" SENT ").kind).toBe("success");
  });

  it("data invalida e declarada sem lancar; ausente e travessao", () => {
    expect(formatDeliveryAuditDate("nao-e-data")).toBe("Data inválida");
    expect(formatDeliveryAuditDate("")).toBe("—");
    expect(formatDeliveryAuditDate(null)).toBe("—");
    expect(formatDeliveryAuditDate("2026-12-18T12:00:00.000Z")).toMatch(
      /^\d{2}\/\d{2}\/2026 \d{2}:\d{2}$/,
    );
  });

  it("erro nao apaga leitura confirmada nem vira vazio", () => {
    expect(
      resolveDeliveryAuditView({ isError: true, isLoading: false, rowCount: 3 }),
    ).toBe("error-with-data");
    expect(
      resolveDeliveryAuditView({ isError: true, isLoading: false, rowCount: undefined }),
    ).toBe("error");
    expect(
      resolveDeliveryAuditView({ isError: true, isLoading: false, rowCount: 0 }),
    ).toBe("error");
    expect(
      resolveDeliveryAuditView({ isError: false, isLoading: true, rowCount: undefined }),
    ).toBe("loading");
    expect(
      resolveDeliveryAuditView({ isError: false, isLoading: false, rowCount: 0 }),
    ).toBe("empty");
    expect(
      resolveDeliveryAuditView({ isError: false, isLoading: false, rowCount: 2 }),
    ).toBe("data");
  });
});
