import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildAdminSubscriptionSummary,
  subscriptionActiveLabel,
} from "../AdminProfileGovernanceUtils";

describe("onda347 admin-usuarios: assinatura do detalhe sem estado inventado", () => {
  it("active ausente/nulo/fora do contrato é desconhecido, não ativo", () => {
    for (const active of [undefined, null, "false", "true", 1, 0]) {
      expect(buildAdminSubscriptionSummary({ id: "s1", active }).active).toBeNull();
    }
    expect(subscriptionActiveLabel(null)).toBe("assinatura: estado desconhecido");
  });

  it("active provado true/false é preservado", () => {
    expect(buildAdminSubscriptionSummary({ id: "s1", active: true }).active).toBe(true);
    expect(buildAdminSubscriptionSummary({ id: "s1", active: false }).active).toBe(false);
    expect(subscriptionActiveLabel(true)).toBe("assinatura ativa");
    expect(subscriptionActiveLabel(false)).toBe("assinatura inativa");
  });

  it("plano/status ausentes não viram basic/implicit_basic", () => {
    const summary = buildAdminSubscriptionSummary({ id: "s1", active: true });
    expect(summary.planType).toBeNull();
    expect(summary.status).toBeNull();
    const proven = buildAdminSubscriptionSummary({
      id: "s1",
      plan_type: " premium ",
      status: "active",
    });
    expect(proven.planType).toBe("premium");
    expect(proven.status).toBe("active");
  });

  it("amount_cents desconhecido/inválido não vira 0; zero provado continua 0", () => {
    for (const amount_cents of [undefined, null, "1990", -1, 19.9, Number.NaN]) {
      expect(buildAdminSubscriptionSummary({ id: "s1", amount_cents }).amountCents).toBeNull();
    }
    expect(buildAdminSubscriptionSummary({ id: "s1", amount_cents: 0 }).amountCents).toBe(0);
    expect(buildAdminSubscriptionSummary({ id: "s1", amount_cents: 1990 }).amountCents).toBe(1990);
  });

  it("id/datas só texto provado; sem linha é null (não assinatura inventada)", () => {
    expect(buildAdminSubscriptionSummary(null)).toBeNull();
    expect(buildAdminSubscriptionSummary(undefined)).toBeNull();
    const summary = buildAdminSubscriptionSummary({ started_at: 123, expires_at: "  " });
    expect(summary.id).toBeNull();
    expect(summary.startedAt).toBeNull();
    expect(summary.expiresAt).toBeNull();
  });

  it("serviço e card usam o SSOT, sem active !== false nem defaults inventados", () => {
    const service = readFileSync(
      resolve(__dirname, "../AdminProfileGovernanceService.ts"),
      "utf8",
    );
    expect(service).toContain("buildAdminSubscriptionSummary(");
    expect(service).not.toContain("subscriptionResult.data.active !== false");
    expect(service).not.toContain('"implicit_basic"');
    const card = readFileSync(
      resolve(__dirname, "../../identity/components/cards/GovernanceCard.tsx"),
      "utf8",
    );
    expect(card).toContain("subscriptionActiveLabel(detail.subscription?.active ?? null)");
    expect(card).toContain("plano desconhecido");
  });
});
