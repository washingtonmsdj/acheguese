import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 304B — projeção pública do alerta não inventa fato.
// A tabela community_alerts não tem seen_personally/started_at_approx/
// is_happening_now/still_risky/expires_at: _toPublic fabricava
// seen_personally=true (badge "Relato indireto" nunca aparecia),
// still_risky/is_happening_now derivados do status, started="just_now"
// e expiração fixa de 24h — ignorando o SSOT ALERT_EXPIRY_MINUTES
// (60–180 min por categoria, espelho da RPC). Tiroteio exibia ~23h
// restantes num alerta que expira em 60 min.

const state = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({ data: state.row, error: null }),
        }),
      }),
    }),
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
    type: "tiroteio_disparos",
    status: "ativo",
    location_id: "loc-1",
    latitude: null,
    longitude: null,
    neighborhood_display: "Centro",
    city: "Salvador",
    title: "Tiroteio",
    description: "Disparos ouvidos na rua principal",
    report_count: 0,
    edit_count: 0,
    created_at: "2026-12-18T00:00:00.000Z",
    updated_at: "2026-12-18T00:00:00.000Z",
    removed_at: null,
    ...overrides,
  };
}

describe("CommunityAlertService — projeção pública honesta", () => {
  beforeEach(() => {
    state.row = row();
  });

  it("expiração segue ALERT_EXPIRY_MINUTES da categoria, não 24h fixas", async () => {
    const tiroteio = await communityAlertService.getAlertById("alert-1");
    expect(tiroteio?.expires_at).toBe("2026-12-18T01:00:00.000Z");

    state.row = row({ type: "alagamento_deslizamento" });
    const alagamento = await communityAlertService.getAlertById("alert-1");
    expect(alagamento?.expires_at).toBe("2026-12-18T03:00:00.000Z");
  });

  it("não fabrica campos que a leitura não tem", async () => {
    const now = new Date().toISOString();
    state.row = row({ created_at: now, updated_at: now });
    const alert = await communityAlertService.getAlertById("alert-1");
    expect(alert).not.toBeNull();
    expect(alert?.seen_personally).toBeNull(); // desconhecido, nunca fabricado
    expect(alert?.started_at_approx).toBeNull(); // desconhecido, nunca fabricado
    expect(alert?.is_happening_now).toBeNull(); // desconhecido, nunca fabricado
    expect(alert?.still_risky).toBeNull(); // desconhecido, nunca fabricado
  });
});
