import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 310B (mobilidade2): o detalhe admin do motorista afirmava a
// linha que voltasse, sem conferir identidade nem contrato. Linha de
// outro profile_id virava CNH/placa/nota do motorista aberto; presenca
// de outro motorista (ou is_online "false", string truthy) virava
// "online" com localizacao/corrida alheias; documents_verified "false"
// virava "documentos verificados" na tela. Contrato: identidade e
// tipos provados ou erro (fail-closed); ausencia provada (data null,
// presenca []) continua ausencia.

const state = vi.hoisted(() => ({
  detail: { data: null as unknown, error: null as unknown },
  presence: [] as unknown[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => state.detail,
        }),
      }),
    }),
  },
}));

vi.mock("../AdminDriverPresenceReadService", () => ({
  AdminDriverPresenceReadService: {
    list: async () => state.presence,
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { AdminDriverDetailReadService } from "../AdminDriverDetailReadService";

const PROFILE_ID = "profile-1";

function validRow(overrides: Record<string, unknown> = {}) {
  return {
    profile_id: PROFILE_ID,
    license_number: "12345678901",
    license_category: "B",
    license_expiry: "2030-01-01",
    license_state: "BA",
    vehicle_type: "car",
    vehicle_plate: "ABC1D23",
    vehicle_model: "Onix",
    vehicle_year: 2022,
    vehicle_color: "prata",
    documents_verified: true,
    documents_verified_at: "2026-01-01T00:00:00Z",
    background_check_status: "approved",
    background_check_date: "2026-01-01",
    rating: 4.8,
    total_rides: 120,
    total_rides_completed: 110,
    total_rides_cancelled: 10,
    acceptance_rate: 90,
    cancellation_rate: 8,
    can_do_rides: true,
    can_do_delivery: false,
    created_at: "2025-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function validPresence(overrides: Record<string, unknown> = {}) {
  return {
    profile_id: PROFILE_ID,
    is_online: true,
    is_available: false,
    current_lat: -12.97,
    current_lng: -38.5,
    last_location_update: "2026-12-18T08:00:00Z",
    last_seen_at: "2026-12-18T08:00:00Z",
    active_ride_id: null,
    active_ride_mode: null,
    ...overrides,
  };
}

describe("AdminDriverDetailReadService identidade/contrato (onda310b)", () => {
  beforeEach(() => {
    state.detail = { data: validRow(), error: null };
    state.presence = [validPresence()];
  });

  it("linha e presenca provadas do proprio motorista sao mescladas", async () => {
    const detail = await AdminDriverDetailReadService.get(PROFILE_ID);
    expect(detail?.profile_id).toBe(PROFILE_ID);
    expect(detail?.is_online).toBe(true);
    expect(detail?.current_lat).toBe(-12.97);
    expect(detail?.documents_verified).toBe(true);
  });

  it("ausencia provada continua ausencia: data null e presenca vazia", async () => {
    state.detail = { data: null, error: null };
    state.presence = [];
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).resolves.toBeNull();

    state.detail = { data: validRow(), error: null };
    const detail = await AdminDriverDetailReadService.get(PROFILE_ID);
    expect(detail?.is_online).toBe(false);
    expect(detail?.current_lat).toBeNull();
  });

  it("payload sem linha (undefined) nao e ausencia provada", async () => {
    state.detail = { data: undefined, error: null };
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).rejects.toThrow();

    state.detail = { data: validRow(), error: null };
    state.presence = null as unknown as unknown[];
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).rejects.toThrow();
  });

  it("linha de outro motorista nao vira detalhe do motorista aberto", async () => {
    state.detail = { data: validRow({ profile_id: "profile-2" }), error: null };
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).rejects.toThrow();
  });

  it("presenca de outro motorista nao e sobreposta ao detalhe", async () => {
    state.presence = [validPresence({ profile_id: "profile-2" })];
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).rejects.toThrow();
  });

  it("presenca duplicada e ambigua: erro, nao a primeira linha", async () => {
    state.presence = [validPresence(), validPresence({ is_online: false })];
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).rejects.toThrow();
  });

  it.each([
    ["documents_verified", "false"],
    ["can_do_rides", "false"],
    ["can_do_delivery", 1],
    ["rating", "4.8"],
    ["rating", 7],
    ["total_rides", -1],
    ["total_rides_completed", 1.5],
    ["vehicle_year", "2022"],
    ["license_number", 123],
    ["created_at", null],
  ])("campo %s fora do contrato (%s) lanca em vez de afirmar", async (field, value) => {
    state.detail = { data: validRow({ [field]: value }), error: null };
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).rejects.toThrow();
  });

  it.each([
    ["is_online", "false"],
    ["is_available", "true"],
    ["current_lat", "-12.97"],
    ["current_lat", 999],
    ["current_lng", -999],
    ["active_ride_id", 42],
  ])("presenca %s fora do contrato (%s) lanca em vez de afirmar", async (field, value) => {
    state.presence = [validPresence({ [field]: value })];
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).rejects.toThrow();
  });

  it("profileId vazio e erro, nao consulta sem identidade", async () => {
    await expect(AdminDriverDetailReadService.get("")).rejects.toThrow();
    await expect(AdminDriverDetailReadService.get("   ")).rejects.toThrow();
  });

  it("erro explicito da leitura continua propagando", async () => {
    state.detail = { data: null, error: { message: "boom" } };
    await expect(AdminDriverDetailReadService.get(PROFILE_ID)).rejects.toThrow("boom");
  });
});
