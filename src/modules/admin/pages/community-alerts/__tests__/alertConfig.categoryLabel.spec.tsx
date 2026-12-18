/**
 * Onda 22 (Comunidade C) — helper único getAlertCategoryLabel (SSOT).
 *
 * Até a onda 21 o fallback de categoria desconhecida divergia por
 * superfície: o AlertCard rotulava "Alerta" (fallback local), enquanto
 * analytics/review/table do admin indexavam
 * ALERT_CATEGORY_LABELS[alert.category as AlertCategory] direto — e o
 * AdminCommunityAlertsService faz cast de row.type sem normalizar, então
 * categoria fora da lista (legado/cast, ex. "security" da taxonomy
 * removida na onda 17) virava badge/célula em branco no admin. Mesma
 * regra, dois fallbacks, nenhum declarado.
 *
 * Trava: helper no alertConfig (+ barrel) é a única porta de leitura de
 * label por categoria; conhecida = ALERT_CATEGORY_LABELS, desconhecida/
 * nula/chave de protótipo = "Alerta" (sem slug, sem inventar categoria,
 * sem branco); card + 3 superfícies admin consomem o helper e nenhuma
 * indexa o Record com cast.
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
  ALERT_CATEGORY_LABELS,
  getAlertCategoryLabel,
} from "@/core/community/alerts/config/alertConfig";
import { ALERT_CATEGORY_VALUES, type AlertCategory } from "@/core/community/alerts/domain/types";
import { AdminCommunityAlertsAnalytics } from "@/modules/admin/pages/community-alerts/AdminCommunityAlertsAnalytics";
import { AdminCommunityAlertsReviewList } from "@/modules/admin/pages/community-alerts/AdminCommunityAlertsReviewList";
import { AdminCommunityAlertsTable } from "@/modules/admin/pages/community-alerts/AdminCommunityAlertsTable";
import type { AlertAdminItem } from "@/modules/admin/pages/community-alerts/AdminCommunityAlerts.types";

function makeAdminAlert(
  overrides: Partial<AlertAdminItem> = {},
): AlertAdminItem {
  return {
    id: "alert-1",
    category: "security" as AlertCategory,
    neighborhood_display: "Centro",
    city: "Salvador",
    description: "Descrição do alerta de teste.",
    status: "ativo",
    report_count: 3,
    created_at: "2026-12-17T08:00:00.000Z",
    ...overrides,
  };
}

describe("getAlertCategoryLabel — SSOT (onda 22)", () => {
  it("categoria conhecida mostra ALERT_CATEGORY_LABELS (todas as 8)", () => {
    for (const category of ALERT_CATEGORY_VALUES) {
      expect(getAlertCategoryLabel(category)).toBe(
        ALERT_CATEGORY_LABELS[category],
      );
    }
  });

  it("desconhecida/nula/protótipo rotula Alerta, sem slug nem branco", () => {
    for (const value of [
      "security",
      "risco",
      "",
      null,
      undefined,
      "toString",
      "constructor",
      "__proto__",
    ]) {
      expect(getAlertCategoryLabel(value)).toBe("Alerta");
    }
  });

  it("admin (analytics/review/table) não deixa categoria desconhecida em branco", () => {
    const alert = makeAdminAlert();

    const analytics = render(
      <AdminCommunityAlertsAnalytics
        topReported={[alert]}
        categoryStats={{ security: 2 } as never}
      />,
    );
    expect(screen.getAllByText(/Alerta/).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/security/)).toBeNull();
    analytics.unmount();

    const review = render(
      <AdminCommunityAlertsReviewList
        reviewAlerts={[alert]}
        isClearingReview={false}
        onClearReview={() => undefined}
        onOpenRemoveDialog={() => undefined}
      />,
    );
    expect(screen.getByText("Alerta")).toBeTruthy();
    review.unmount();

    render(
      <AdminCommunityAlertsTable
        alertsData={{ data: [alert], page: 1, totalPages: 1 }}
        isLoading={false}
        page={1}
        isClearingReview={false}
        isEndingAlert={false}
        onPageChange={() => undefined}
        onClearReview={() => undefined}
        onEndAlert={() => undefined}
        onOpenRemoveDialog={() => undefined}
      />,
    );
    expect(screen.getByText("Alerta")).toBeTruthy();
    expect(screen.queryByText("security")).toBeNull();
  });

  it("card + admin consomem o helper; nenhuma superfície indexa com cast", () => {
    const surfaces = [
      "src/core/community/alerts/components/AlertCard.tsx",
      "src/modules/admin/pages/community-alerts/AdminCommunityAlertsAnalytics.tsx",
      "src/modules/admin/pages/community-alerts/AdminCommunityAlertsReviewList.tsx",
      "src/modules/admin/pages/community-alerts/AdminCommunityAlertsTable.tsx",
    ];
    for (const surface of surfaces) {
      const source = fs.readFileSync(
        path.join(process.cwd(), surface),
        "utf8",
      );
      expect(source, surface).toContain("getAlertCategoryLabel");
      expect(source, surface).not.toContain("ALERT_CATEGORY_LABELS[");
      expect(source, surface).not.toContain("as AlertCategory");
    }

    const barrel = fs.readFileSync(
      path.join(process.cwd(), "src/core/community/alerts/index.ts"),
      "utf8",
    );
    expect(barrel).toContain("getAlertCategoryLabel");
  });
});
