/**
 * Onda 23 (Comunidade C) — helper único getAlertStatusLabel (SSOT).
 *
 * Até a onda 22 o fallback de status desconhecido era regra duplicada:
 * AlertCard e AdminCommunityAlertBadges repetiam o mesmo ternário
 * (conhecido ? ALERT_STATUS_LABELS[status] : ALERT_STATUS_LABELS.encerrado),
 * com a decisão de label acoplada à presença da chave no Record local de
 * apresentação (cor no card, variante no admin), e o filtro admin
 * indexava o Record direto. Categoria já tinha porta única desde a
 * onda 22 (getAlertCategoryLabel); status, não.
 *
 * Trava: helper no alertConfig (+ barrel) é a única porta de leitura de
 * label por status; conhecido = ALERT_STATUS_LABELS, desconhecido/nulo/
 * chave de protótipo/legado em inglês = "Encerrado" (fail-closed, nunca
 * "Ativo" — alias legado é trabalho do _normalizeStatus no service, não
 * do label); card + badge/filtro admin consomem o helper e nenhuma
 * superfície indexa o Record.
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

vi.mock("@/core/community/alerts/components/AlertReportDialog", () => ({
  AlertReportDialog: () => null,
}));

import {
  ALERT_STATUS_LABELS,
  getAlertStatusLabel,
} from "@/core/community/alerts/config/alertConfig";
import {
  ALERT_STATUS_VALUES,
  type AlertStatus,
  type CommunityAlertPublic,
} from "@/core/community/alerts/domain/types";
import { AlertCard } from "@/core/community/alerts/components/AlertCard";
import { getAlertStatusBadge } from "@/modules/admin/pages/community-alerts/AdminCommunityAlertBadges";

function makeAlert(
  overrides: Partial<CommunityAlertPublic> = {},
): CommunityAlertPublic {
  const now = new Date();
  return {
    id: "alert-1",
    author_profile_id: "profile-1",
    category: "tiroteio_disparos",
    status: "ativo",
    location_id: "location-1",
    latitude: null,
    longitude: null,
    neighborhood_display: "Centro",
    city: "Salvador",
    description: "Descrição do alerta de teste.",
    seen_personally: true,
    started_at_approx: "just_now",
    is_happening_now: true,
    still_risky: true,
    expires_at: new Date(now.getTime() + 60 * 60_000).toISOString(),
    report_count: 0,
    edit_count: 0,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    ...overrides,
  };
}

describe("getAlertStatusLabel — SSOT (onda 23)", () => {
  it("status conhecido mostra ALERT_STATUS_LABELS (todos os 4)", () => {
    for (const status of ALERT_STATUS_VALUES) {
      expect(getAlertStatusLabel(status)).toBe(ALERT_STATUS_LABELS[status]);
    }
  });

  it("desconhecido/nulo/protótipo/legado rotula Encerrado, nunca Ativo", () => {
    for (const value of [
      "active",
      "cancelled",
      "dismissed",
      "expirado_mas_ativo",
      "",
      null,
      undefined,
      "toString",
      "constructor",
      "__proto__",
    ]) {
      expect(getAlertStatusLabel(value)).toBe(ALERT_STATUS_LABELS.encerrado);
      expect(getAlertStatusLabel(value)).not.toBe(ALERT_STATUS_LABELS.ativo);
    }
  });

  it("card e badge admin mostram o label do helper, incl. desconhecido", () => {
    for (const status of ALERT_STATUS_VALUES) {
      const badge = getAlertStatusBadge(status) as {
        props: { children: string };
      };
      expect(badge.props.children).toBe(getAlertStatusLabel(status));
    }
    const unknownBadge = getAlertStatusBadge("cancelled" as AlertStatus) as {
      props: { children: string };
    };
    expect(unknownBadge.props.children).toBe(getAlertStatusLabel("cancelled"));

    render(
      <AlertCard alert={makeAlert({ status: "active" as AlertStatus })} />,
    );
    expect(screen.getByText(getAlertStatusLabel("active"))).toBeTruthy();
    expect(screen.queryByText(ALERT_STATUS_LABELS.ativo)).toBeNull();
  });

  it("card + badge/filtro admin consomem o helper; nenhuma indexa o Record", () => {
    const surfaces = [
      "src/core/community/alerts/components/AlertCard.tsx",
      "src/modules/admin/pages/community-alerts/AdminCommunityAlertBadges.tsx",
      // Filtro consome ALERT_STATUS_FILTER_OPTIONS; quem deriva do SSOT e o model.
      "src/modules/admin/pages/moderationFilters.model.ts",
    ];
    for (const surface of surfaces) {
      const source = fs.readFileSync(
        path.join(process.cwd(), surface),
        "utf8",
      );
      expect(source, surface).toContain("getAlertStatusLabel");
      expect(source, surface).not.toContain("ALERT_STATUS_LABELS[");
      expect(source, surface).not.toContain("ALERT_STATUS_LABELS.encerrado");
    }

    const barrel = fs.readFileSync(
      path.join(process.cwd(), "src/core/community/alerts/index.ts"),
      "utf8",
    );
    expect(barrel).toContain("getAlertStatusLabel");
  });
});
