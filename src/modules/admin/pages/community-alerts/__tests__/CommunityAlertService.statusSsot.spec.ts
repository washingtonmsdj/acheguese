import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Onda 19 (Comunidade C) — status de alerta comunitário tem UMA lista
// runtime, no domínio (mesmo padrão de categoria/started/motivo, ondas
// 16/18). Antes: AlertStatus era union sem lista; a enumeração vivia
// repetida nos SelectItem do filtro admin, nos labels do badge admin e
// nas heurísticas de substring do _normalizeStatus — que ainda divergia
// do mapa legado da migration de reparo
// (20260825234410: open/active/in_progress→ativo, resolved/closed/
// ended→encerrado, expired→expirado, removed/deleted→removido, com
// CHECK status IN ('ativo','encerrado','expirado','removido')).
// 'in_progress' caía em 'encerrado' no cliente e qualquer status com
// 'expir'/'remov' no meio era reclassificado por substring. Como as
// migrations seguem pendentes (#660), o alias legado não pode cair:
// ele vira mapa exato espelhando a migration, e desconhecido segue
// fail-closed em 'encerrado' (nunca 'ativo').

const state = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "order", "eq", "in", "not"]) {
        chain[m] = () => chain;
      }
      chain.limit = () =>
        Promise.resolve({ data: state.rows, error: null });
      chain.maybeSingle = () =>
        Promise.resolve({ data: state.rows[0] ?? null, error: null });
      return chain;
    },
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { communityAlertService } from "@/core/community/alerts/services/CommunityAlertService";
import { ALERT_STATUS_VALUES, type AlertStatus } from "@/core/community/alerts/domain/types";
import { ALERT_STATUS_LABELS } from "@/core/community/alerts/config/alertConfig";
import { getAlertStatusBadge } from "@/modules/admin/pages/community-alerts/AdminCommunityAlertBadges";

const NOW = new Date("2026-12-17T12:00:00.000Z");

function row(status: string) {
  return {
    id: `alert-${status}`,
    profile_id: "profile-1",
    type: "risco_na_via",
    status,
    location_id: "loc-1",
    latitude: -12.97,
    longitude: -38.5,
    neighborhood_display: "Centro",
    city: "Salvador",
    title: null,
    description: "Relato",
    report_count: 0,
    edit_count: 0,
    created_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
    removed_at: null,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  state.rows = [];
});
afterEach(() => vi.useRealTimers());

describe("status de alerta — lista runtime única (SSOT domínio)", () => {
  it("lista espelha o CHECK SQL e os labels cobrem exatamente a lista, na ordem", () => {
    expect([...ALERT_STATUS_VALUES]).toEqual([
      "ativo",
      "encerrado",
      "expirado",
      "removido",
    ]);
    expect(Object.keys(ALERT_STATUS_LABELS)).toEqual([
      ...ALERT_STATUS_VALUES,
    ]);
  });

  it("canônicos preservados; legado segue o mapa exato da migration de reparo", async () => {
    const cases: Array<[string, AlertStatus]> = [
      ["ativo", "ativo"],
      ["encerrado", "encerrado"],
      ["expirado", "expirado"],
      ["removido", "removido"],
      ["open", "ativo"],
      ["active", "ativo"],
      ["in_progress", "ativo"],
      ["resolved", "encerrado"],
      ["closed", "encerrado"],
      ["ended", "encerrado"],
      ["expired", "expirado"],
      ["removed", "removido"],
      ["deleted", "removido"],
    ];
    state.rows = cases.map(([raw]) => row(raw));
    const alerts = await communityAlertService.getAlertsByProfile("p1");
    expect(alerts.map((a) => a.status)).toEqual(
      cases.map(([, expected]) => expected),
    );
  });

  it("desconhecido/substring é fail-closed: encerrado, nunca acontecendo agora", async () => {
    // 'cancelled'/'dismissed' são do AlertStatus homônimo em inglês
    // (shared/types/global.constants, outro domínio) — não são status
    // deste domínio e não podem virar 'ativo' nem por substring.
    state.rows = [
      row("cancelled"),
      row("dismissed"),
      row("expirado_mas_ativo"),
      row("removido_parcial"),
    ];
    const alerts = await communityAlertService.getAlertsByProfile("p1");
    expect(alerts.map((a) => a.status)).toEqual([
      "encerrado",
      "encerrado",
      "encerrado",
      "encerrado",
    ]);
    expect(alerts.every((a) => !a.is_happening_now)).toBe(true);
  });

  it("badge admin: label vem do SSOT e desconhecido não vira Ativo", () => {
    for (const status of ALERT_STATUS_VALUES) {
      const badge = getAlertStatusBadge(status) as {
        props: { children: string };
      };
      expect(badge.props.children).toBe(ALERT_STATUS_LABELS[status]);
    }
    const unknown = getAlertStatusBadge("cancelled" as AlertStatus) as {
      props: { children: string };
    };
    expect(unknown.props.children).toBe(ALERT_STATUS_LABELS.encerrado);
  });

  it("filtro admin consome a lista; nenhum fallback p/ 'ativo' nos badges", () => {
    const filters = readFileSync(
      "src/modules/admin/pages/community-alerts/AdminCommunityAlertsFilters.tsx",
      "utf8",
    );
    expect(filters).toContain("ALERT_STATUS_FILTER_OPTIONS");
    const filterModel = readFileSync(
      "src/modules/admin/pages/moderationFilters.model.ts",
      "utf8",
    );
    expect(filterModel).toContain("ALERT_STATUS_VALUES");
    expect(filterModel).toContain("getAlertStatusLabel");
    expect(filters).not.toMatch(/SelectItem value="(ativo|encerrado|expirado|removido)"/);

    const badges = readFileSync(
      "src/modules/admin/pages/community-alerts/AdminCommunityAlertBadges.tsx",
      "utf8",
    );
    expect(badges).not.toContain("?? variants.ativo");

    const card = readFileSync(
      "src/core/community/alerts/components/AlertCard.tsx",
      "utf8",
    );
    expect(card).not.toContain("?? config.ativo");
  });
});
