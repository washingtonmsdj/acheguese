/**
 * Onda 27 (Comunidade C) — declaração do autor não é fabricada na leitura.
 *
 * O modal coleta e o schema valida seen_personally / started_at_approx /
 * is_happening_now / still_risky (inclusive relato indireto e "não está
 * acontecendo / sem risco"), mas a RPC vigente create_community_alert
 * (20260713151000) só lê category/description/location/title do payload
 * e community_alerts não tem essas colunas: a declaração é descartada.
 * A leitura então fabricava seen_personally=true, started="just_now",
 * is_happening_now=still_risky=(status==="ativo") — relato indireto
 * virava direto, o chip "Relato indireto" nunca aparecia e alerta que o
 * autor declarou encerrado/sem risco era apresentado acontecendo agora.
 *
 * Correção honesta sem migration: campo sem persistência é null
 * (desconhecido) no tipo de leitura e no service; o card só mostra chip
 * quando o valor é conhecidamente false. Persistir a declaração
 * (colunas + RPC) é pós-#660; aí null vira o valor real sem mudar a UI.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

vi.mock("./AlertReportDialog", () => ({
  AlertReportDialog: () => null,
}));

import { communityAlertService } from "../services/CommunityAlertService";
import type { CommunityAlertPublic } from "../domain/types";
import { AlertCard } from "./AlertCard";

function row(over: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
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
    title: null,
    description: "Relato",
    report_count: 0,
    edit_count: 0,
    created_at: now,
    updated_at: now,
    removed_at: null,
    ...over,
  };
}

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
    seen_personally: null,
    started_at_approx: null,
    is_happening_now: null,
    still_risky: null,
    expires_at: new Date(now.getTime() + 60 * 60_000).toISOString(),
    report_count: 0,
    edit_count: 0,
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    ...overrides,
  };
}

describe("declaração do autor — desconhecido é null, nunca fabricado (onda 27)", () => {
  it("service não inventa seen/started/acontecendo/risco p/ alerta ativo", async () => {
    state.rows = [row()];
    const [alert] = await communityAlertService.getAlerts({});
    expect(alert.status).toBe("ativo");
    expect(alert.seen_personally).toBeNull();
    expect(alert.started_at_approx).toBeNull();
    expect(alert.is_happening_now).toBeNull();
    expect(alert.still_risky).toBeNull();
  });

  it("service também não inventa p/ encerrado/expirado do histórico", async () => {
    state.rows = [row({ status: "encerrado" })];
    const [alert] = await communityAlertService.getAlertsByProfile("p1");
    expect(alert.seen_personally).toBeNull();
    // Encerrado prova false (onda 316), não desconhecido.
    expect(alert.is_happening_now).toBe(false);
    expect(alert.still_risky).toBe(false);
  });

  it("card com declaração desconhecida não afirma indireto nem encerrado", () => {
    render(<AlertCard alert={makeAlert()} />);
    expect(screen.queryByText("Relato indireto")).toBeNull();
    expect(screen.queryByText("Situação pode ter se encerrado")).toBeNull();
  });

  it("card mostra os chips só quando o valor é conhecidamente false", () => {
    render(
      <AlertCard
        alert={makeAlert({ seen_personally: false, still_risky: false })}
      />,
    );
    expect(screen.getByText("Relato indireto")).toBeTruthy();
    expect(screen.getByText("Situação pode ter se encerrado")).toBeTruthy();
  });
});
