import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Onda 16 (Comunidade C) — categoria de alerta tem UMA lista runtime.
// Antes: a mesma enumeração de 8 categorias vivia em 5 listas no cliente
// (union em domain/types, CATEGORY_VALUES no service, VALID_CATEGORIES no
// schema, union duplicada no admin, chaves de TTL/labels no config) + uma
// enumeração morta e divergente em core/taxonomy/categories (security/
// traffic/..., zero consumidores). Adicionar categoria a uma lista sem as
// outras = schema aceita e service rebaixa p/ fallback (TTL errado), ou
// TTL/label faltando sem o compilador reclamar. Correção: a lista vive em
// domain/types (ALERT_CATEGORY_VALUES), o tipo deriva dela, TTL/labels são
// Record exaustivos, e service/schema/admin consomem a mesma lista.

const state = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "order", "eq", "in", "not", "is", "gte", "lte"]) {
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

import { communityAlertService } from "./CommunityAlertService";
import { ALERT_CATEGORY_VALUES } from "../domain/types";
import {
  ALERT_CATEGORY_LABELS,
  ALERT_EXPIRY_MINUTES,
} from "../config/alertConfig";
import { createAlertSchema } from "../schemas/alertSchema";

const NOW = new Date("2026-12-17T12:00:00.000Z");

function row(type: string) {
  return {
    id: `alert-${type}`,
    profile_id: "profile-1",
    type,
    status: "ativo",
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

describe("categoria de alerta — lista runtime única (SSOT domínio)", () => {
  it("TTL e labels cobrem exatamente a lista, na mesma ordem", () => {
    expect(Object.keys(ALERT_EXPIRY_MINUTES)).toEqual([
      ...ALERT_CATEGORY_VALUES,
    ]);
    expect(Object.keys(ALERT_CATEGORY_LABELS)).toEqual([
      ...ALERT_CATEGORY_VALUES,
    ]);
  });

  it("schema aceita cada categoria da lista e rejeita a enumeração morta da taxonomy", () => {
    const payload = (category: string) => ({
      category,
      location_id: "00000000-0000-4000-8000-000000000001",
      description: "Relato observável do ocorrido no local agora",
      seen_personally: true,
      started_at_approx: "just_now",
      is_happening_now: true,
      still_risky: true,
      confirm_real: true,
      confirm_no_ops: true,
      confirm_consequences: true,
    });
    for (const value of ALERT_CATEGORY_VALUES) {
      expect(createAlertSchema.safeParse(payload(value)).success).toBe(true);
    }
    // A antiga enumeração da taxonomy (security/traffic/..., removida na
    // onda 17) não é categoria de alerta comunitário e não entra no feed.
    expect(createAlertSchema.safeParse(payload("security")).success).toBe(
      false,
    );
  });

  it("service preserva cada categoria (sem rebaixar p/ fallback) com o TTL dela", async () => {
    state.rows = ALERT_CATEGORY_VALUES.map(row);
    const alerts = await communityAlertService.getAlerts({});
    expect(alerts.map((a) => a.category)).toEqual([
      ...ALERT_CATEGORY_VALUES,
    ]);
    for (const alert of alerts) {
      expect(alert.expires_at).toBe(
        new Date(
          NOW.getTime() + ALERT_EXPIRY_MINUTES[alert.category] * 60_000,
        ).toISOString(),
      );
    }
  });
});
