import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Onda 15 (Comunidade C) — TTL de alerta no feed.
// ALERT_EXPIRY_MINUTES (alertConfig) é a fonte declarada por categoria
// (60–180 min), mas o service fabricava expires_at = created_at + 24h
// p/ todas e o feed só filtrava status='ativo' — sem transição
// server-side p/ 'expirado', tiroteio de 3h atrás seguia "acontecendo
// agora" com countdown de ~21h. Correção na fonte (service SSOT de
// leitura): expires_at deriva do config e status ativo vencido vira
// 'expirado' na leitura (feed/mapa já filtram ativo; histórico do dono
// continua vendo o item, agora rotulado certo).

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
import { ALERT_EXPIRY_MINUTES } from "../config/alertConfig";

const NOW = new Date("2026-12-17T12:00:00.000Z");

function row(over: Record<string, unknown> = {}) {
  return {
    id: "alert-1",
    profile_id: "profile-1",
    type: "tiroteio_disparos",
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
    ...over,
  };
}

const minutesAgo = (m: number) =>
  new Date(NOW.getTime() - m * 60_000).toISOString();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  state.rows = [];
});
afterEach(() => vi.useRealTimers());

describe("CommunityAlertService — TTL por categoria (SSOT alertConfig)", () => {
  it("expires_at = created_at + ALERT_EXPIRY_MINUTES[categoria], não +24h", async () => {
    state.rows = [row()];
    const [alert] = await communityAlertService.getAlerts({});
    expect(alert.expires_at).toBe(
      new Date(
        NOW.getTime() + ALERT_EXPIRY_MINUTES.tiroteio_disparos * 60_000,
      ).toISOString(),
    );
    expect(alert.status).toBe("ativo");
    // Declaração não persistida = desconhecido, não fabricado (onda 27).
    expect(alert.is_happening_now).toBeNull();
  });

  it("categoria longa usa o próprio TTL (alagamento 180min)", async () => {
    state.rows = [
      row({ type: "alagamento_deslizamento", created_at: minutesAgo(120) }),
    ];
    const alerts = await communityAlertService.getAlerts({});
    expect(alerts).toHaveLength(1);
    expect(alerts[0].expires_at).toBe(
      new Date(NOW.getTime() + 60 * 60_000).toISOString(),
    );
  });

  it("ativo vencido sai do feed (fail-closed, sem depender de job server-side)", async () => {
    state.rows = [
      row({ id: "vencido", created_at: minutesAgo(61) }),
      row({ id: "vivo", created_at: minutesAgo(59) }),
    ];
    const alerts = await communityAlertService.getAlerts({});
    expect(alerts.map((a) => a.id)).toEqual(["vivo"]);
  });

  it("histórico do dono mantém o vencido, rotulado expirado e não-acontecendo", async () => {
    state.rows = [row({ created_at: minutesAgo(180) })];
    const [alert] = await communityAlertService.getAlertsByProfile("p1");
    expect(alert.status).toBe("expirado");
    // Onda 316B: expirado é provado não-acontecendo/sem risco vigente.
    expect(alert.is_happening_now).toBe(false);
    expect(alert.still_risky).toBe(false);
  });

  it("encerrado/removido não são re-rotulados pela expiração", async () => {
    state.rows = [
      row({ id: "e", status: "encerrado", created_at: minutesAgo(600) }),
      row({
        id: "r",
        status: "ativo",
        removed_at: minutesAgo(10),
        created_at: minutesAgo(600),
      }),
    ];
    const alerts = await communityAlertService.getAlertsByProfile("p1");
    expect(alerts.map((a) => a.status)).toEqual(["encerrado", "removido"]);
  });

  it("tipo desconhecido cai na categoria fallback e no TTL dela", async () => {
    state.rows = [row({ type: "legado_x", created_at: minutesAgo(100) })];
    const alerts = await communityAlertService.getAlerts({});
    // fallback risco_na_via = 180min: 100min ainda vivo
    expect(alerts).toHaveLength(1);
    expect(alerts[0].category).toBe("risco_na_via");
  });
});
