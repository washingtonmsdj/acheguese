import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Onda 316B — alerta vencido não continua "ativo".
// Nenhuma transição encerra community_alerts ao vencer: a linha segue
// status='ativo' e _toPublic projetava ativo/is_happening_now/still_risky
// para sempre, apesar de expires_at no passado e do modal prometer
// "expira automaticamente". Feed/mapa filtravam só por status, então
// risco vencido era afirmado como vigente. created_at inválido ainda
// derrubava a projeção (RangeError no toISOString) e virava null.

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.in = () => builder;
      builder.order = () => builder;
      builder.limit = () => builder;
      builder.is = () => builder;
      builder.not = () => builder;
      builder.gte = () => builder;
      builder.lte = () => builder;
      builder.maybeSingle = () =>
        Promise.resolve({ data: state.rows[0] ?? null, error: null });
      builder.then = (
        resolve: (value: { data: unknown; error: null }) => unknown,
      ) => Promise.resolve({ data: state.rows, error: null }).then(resolve);
      return builder;
    },
  },
}));

vi.mock("@/core/community/services/CommunityRpcService", () => ({
  CommunityRpcService: { createAlert: vi.fn() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { communityAlertService } from "./CommunityAlertService";

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "alert-1",
    profile_id: "profile-1",
    type: "risco_na_via",
    status: "ativo",
    location_id: "loc-1",
    latitude: null,
    longitude: null,
    neighborhood_display: "Centro",
    city: "Salvador",
    title: "Risco na via",
    description: "Obstáculo ocupando a pista principal",
    report_count: 0,
    edit_count: 0,
    created_at: "2026-12-18T11:30:00.000Z",
    updated_at: "2026-12-18T11:30:00.000Z",
    removed_at: null,
    ...overrides,
  };
}

describe("CommunityAlertService — expiração na projeção", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ativo vencido projeta expirado, sem acontecer agora", async () => {
    state.rows = [
      row({
        created_at: "2026-12-15T12:00:00.000Z",
        updated_at: "2026-12-15T12:00:00.000Z",
      }),
    ];
    const alert = await communityAlertService.getAlertById("alert-1");
    expect(alert?.status).toBe("expirado");
    expect(alert?.is_happening_now).toBe(false);
    expect(alert?.still_risky).toBe(false);
    expect(alert?.ended_at).toBe(alert?.expires_at);
  });

  it("feed de ativos exclui o vencido e mantém o vigente", async () => {
    state.rows = [
      row({ id: "vencido", created_at: "2026-12-15T12:00:00.000Z" }),
      row({ id: "vigente" }),
    ];
    const alerts = await communityAlertService.getAlerts({ limit: 10 });
    expect(alerts.map((alert) => alert.id)).toEqual(["vigente"]);
  });

  it("created_at inválido não derruba nem afirma ativo", async () => {
    state.rows = [row({ created_at: "data-invalida" })];
    const alert = await communityAlertService.getAlertById("alert-1");
    expect(alert?.status).toBe("expirado");
    expect(alert?.is_happening_now).toBe(false);
  });

  it("encerrado antigo continua encerrado, não vira expirado", async () => {
    state.rows = [
      row({ status: "encerrado", created_at: "2026-12-15T12:00:00.000Z" }),
    ];
    const alert = await communityAlertService.getAlertById("alert-1");
    expect(alert?.status).toBe("encerrado");
  });
});
