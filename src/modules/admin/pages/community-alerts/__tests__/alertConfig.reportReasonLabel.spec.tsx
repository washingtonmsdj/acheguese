/**
 * Onda 26 (Comunidade C) — helper único getAlertReportReasonLabel (SSOT).
 *
 * Até a onda 23 o motivo de report era o último label indexado direto:
 * AdminCommunityAlertsReviewList fazia
 * ALERT_REPORT_REASON_LABELS[report.reason], com o tipo
 * `keyof typeof ALERT_REPORT_REASON_LABELS` prometendo um dos 7 motivos
 * sem normalização na borda admin — linha legada/motivo fora da taxonomy
 * virava badge em branco justamente na tela de moderação. Categoria
 * (onda 22) e status (onda 23) já tinham porta única; motivo, não.
 * Desenho registrado na onda 25 (bloqueada); aplicado nesta onda.
 *
 * Trava: helper no alertConfig (+ barrel) é a única porta de leitura de
 * label por motivo; conhecido = ALERT_REPORT_REASON_LABELS,
 * desconhecido/nulo/chave de protótipo/legado = "Motivo não informado"
 * (⭐ distinto de "Outro motivo": fundir com `other` rebaixaria motivo
 * grave legado e esconderia anomalia do moderador — fail-visible, sem
 * inventar classificação); review admin consome o helper e não indexa
 * o Record. Iterar o Record (diálogo) e trava de paridade (writeGate)
 * seguem legítimos, fora desta trava.
 */
import fs from "node:fs";
import path from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Admin importa do barrel, que arrasta hooks/services (Supabase). O mock
// devolve os valores REAIS do alertConfig (importActual), só corta o
// resto do barrel — o helper sob teste é o de produção.
vi.mock("@/core/community/alerts", async () => {
  const config =
    await vi.importActual<typeof import("@/core/community/alerts/config/alertConfig")>("@/core/community/alerts/config/alertConfig");
  return {
    ALERT_CATEGORY_LABELS: config.ALERT_CATEGORY_LABELS,
    ALERT_REPORT_REASON_LABELS: config.ALERT_REPORT_REASON_LABELS,
    ALERT_STATUS_LABELS: config.ALERT_STATUS_LABELS,
    getAlertCategoryLabel: config.getAlertCategoryLabel,
    getAlertReportReasonLabel: config.getAlertReportReasonLabel,
    getAlertStatusLabel: config.getAlertStatusLabel,
  };
});

import {
  ALERT_REPORT_REASON_LABELS,
  getAlertReportReasonLabel,
} from "@/core/community/alerts/config/alertConfig";
import { ALERT_REPORT_REASON_VALUES } from "@/core/community/alerts/domain/types";
import { AdminCommunityAlertsReviewList } from "@/modules/admin/pages/community-alerts/AdminCommunityAlertsReviewList";
import type { AlertAdminItem } from "@/modules/admin/pages/community-alerts/AdminCommunityAlerts.types";

describe("getAlertReportReasonLabel — SSOT (onda 26)", () => {
  it("motivo conhecido mostra ALERT_REPORT_REASON_LABELS (todos os 7)", () => {
    for (const reason of ALERT_REPORT_REASON_VALUES) {
      expect(getAlertReportReasonLabel(reason)).toBe(
        ALERT_REPORT_REASON_LABELS[reason],
      );
    }
  });

  it("desconhecido/nulo/protótipo/legado rotula Motivo não informado, nunca Outro motivo nem branco", () => {
    for (const value of [
      "fake",
      "crime",
      "identification",
      "identifies",
      "",
      null,
      undefined,
      "toString",
      "constructor",
      "__proto__",
    ]) {
      expect(getAlertReportReasonLabel(value)).toBe("Motivo não informado");
      expect(getAlertReportReasonLabel(value)).not.toBe(
        ALERT_REPORT_REASON_LABELS.other,
      );
      expect(getAlertReportReasonLabel(value)).not.toBe("");
    }
  });

  it("review admin mostra o label do helper, incl. motivo desconhecido (badge não-branco)", () => {
    const alert: AlertAdminItem = {
      id: "alert-1",
      category: "tiroteio_disparos",
      neighborhood_display: "Centro",
      city: "Salvador",
      description: "Descrição do alerta de teste.",
      status: "ativo",
      report_count: 2,
      created_at: "2026-12-17T08:00:00.000Z",
      reports: [
        { id: "report-1", reason: "identifies_person" },
        {
          id: "report-2",
          reason: "identification" as keyof typeof ALERT_REPORT_REASON_LABELS,
        },
      ],
    };
    render(
      <AdminCommunityAlertsReviewList
        reviewAlerts={[alert]}
        isClearingReview={false}
        onClearReview={() => {}}
        onOpenRemoveDialog={() => {}}
      />,
    );
    expect(
      screen.getByText(ALERT_REPORT_REASON_LABELS.identifies_person),
    ).toBeTruthy();
    expect(screen.getByText("Motivo não informado")).toBeTruthy();
  });

  it("review admin consome o helper e não indexa o Record; barrel exporta o helper", () => {
    const surface =
      "src/modules/admin/pages/community-alerts/AdminCommunityAlertsReviewList.tsx";
    const source = fs.readFileSync(path.join(process.cwd(), surface), "utf8");
    expect(source, surface).toContain("getAlertReportReasonLabel");
    expect(source, surface).not.toContain("ALERT_REPORT_REASON_LABELS[");

    const barrel = fs.readFileSync(
      path.join(process.cwd(), "src/core/community/alerts/index.ts"),
      "utf8",
    );
    expect(barrel).toContain("getAlertReportReasonLabel");
  });
});
