/**
 * Onda 21 (Comunidade C) — labels do AlertCard derivam da SSOT.
 *
 * O badge de status tinha os labels maiúsculos hardcoded no componente
 * ("ATIVO"/"ENCERRADO"/...), uma segunda fonte ao lado de
 * ALERT_STATUS_LABELS (alertConfig, onda 19): mudar o label no config
 * mudava admin/filtro, mas não o card. E categoria fora da lista vazava
 * o slug cru ("security") no badge e no aria-label.
 *
 * Trava: texto do badge = ALERT_STATUS_LABELS (maiúsculas só via CSS),
 * categoria = ALERT_CATEGORY_LABELS, desconhecidos fail-closed sem slug
 * e sem "Ativo", e nenhum literal de label reenumerado no componente.
 */
import fs from "node:fs";
import path from "node:path";

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./AlertReportDialog", () => ({
  AlertReportDialog: () => null,
}));

import {
  ALERT_CATEGORY_LABELS,
  ALERT_STATUS_LABELS,
} from "../config/alertConfig";
import {
  ALERT_STATUS_VALUES,
  type AlertCategory,
  type AlertStatus,
  type CommunityAlertPublic,
} from "../domain/types";
import { AlertCard } from "./AlertCard";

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

describe("AlertCard — labels SSOT (onda 21)", () => {
  it("badge de status mostra ALERT_STATUS_LABELS, maiúsculas só no CSS", () => {
    for (const status of ALERT_STATUS_VALUES) {
      const { unmount } = render(<AlertCard alert={makeAlert({ status })} />);
      const badge = screen.getByText(ALERT_STATUS_LABELS[status]);
      expect(badge.className).toContain("uppercase");
      unmount();
    }
  });

  it("status desconhecido nunca rotula Ativo (fail-closed Encerrado)", () => {
    render(
      <AlertCard
        alert={makeAlert({ status: "active" as AlertStatus })}
      />,
    );
    expect(screen.getByText(ALERT_STATUS_LABELS.encerrado)).toBeTruthy();
    expect(screen.queryByText(ALERT_STATUS_LABELS.ativo)).toBeNull();
  });

  it("categoria mostra ALERT_CATEGORY_LABELS; desconhecida não vaza slug", () => {
    const { unmount } = render(<AlertCard alert={makeAlert()} />);
    expect(
      screen.getByText(ALERT_CATEGORY_LABELS.tiroteio_disparos),
    ).toBeTruthy();
    unmount();

    render(
      <AlertCard
        alert={makeAlert({ category: "security" as AlertCategory })}
      />,
    );
    expect(screen.queryByText("security")).toBeNull();
    expect(screen.getByText("Alerta")).toBeTruthy();
    expect(screen.getByLabelText("Alerta: Alerta")).toBeTruthy();
  });

  it("componente não reenumera labels de status/categoria", () => {
    const source = fs.readFileSync(
      path.join(
        process.cwd(),
        "src/core/community/alerts/components/AlertCard.tsx",
      ),
      "utf8",
    );
    expect(source).toContain("getAlertStatusLabel");
    expect(source).toContain("getAlertCategoryLabel");
    for (const literal of [
      '"ATIVO"',
      '"ENCERRADO"',
      '"EXPIRADO"',
      '"REMOVIDO"',
      "?? alert.category",
    ]) {
      expect(source, literal).not.toContain(literal);
    }
  });
});
