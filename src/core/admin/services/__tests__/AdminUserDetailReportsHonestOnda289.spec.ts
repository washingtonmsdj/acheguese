import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 289A (admin usuarios): loadRideReports tratava erro de
// leitura como "sem denuncias" (warn + listas vazias), e erro ao
// resolver nomes como reporter_name "Usuario" inventado. A tela
// de detalhe deriva score de risco destas listas — falha virava
// risco baixo afirmado. Erro agora lanca; nome nao resolvido e
// null (a UI ja omite "Por ..." sem nome).

type Payload = { data: unknown[] | null; error: unknown };

const store = vi.hoisted(() => ({
  queue: [] as Payload[],
  names: [] as Array<{ id: string; name?: string | null }>,
  namesError: null as Error | null,
}));

class FakeBuilder {
  select() { return this; }
  eq() { return this; }
  neq() { return this; }
  order() { return this; }
  range(): Promise<Payload> {
    return Promise.resolve(store.queue.shift() ?? { data: [], error: null });
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfilesByIds: vi.fn(async () => {
      if (store.namesError) throw store.namesError;
      return store.names;
    }),
  },
}));

vi.mock("@/core/admin/services/AdminDriverDetailReadService", () => ({
  AdminDriverDetailReadService: { get: vi.fn(async () => null) },
}));

vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: { listByDriverProfile: vi.fn(async () => []) },
}));

import { AdminUserDetailService } from "../AdminUserDetailService";

const row = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  title: "Denuncia",
  description: "Descricao",
  severity: "critical",
  status: "pending",
  created_at: "2026-01-01T00:00:00.000Z",
  reported_at: "2026-01-02T00:00:00.000Z",
  reporter_profile_id: "reporter-1",
  ...over,
});

beforeEach(() => {
  store.queue = [];
  store.names = [];
  store.namesError = null;
});

describe("AdminUserDetailService.loadRideReports honesto (onda 289A)", () => {
  it("erro em qualquer das tres consultas lanca — erro != sem denuncias", async () => {
    store.queue = [
      { data: [row()], error: null },
      { data: null, error: { message: "permission denied", code: "42501" } },
      { data: [], error: null },
    ];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow("permission denied");
  });

  it("tabela ausente tambem lanca, nao vira lista vazia", async () => {
    store.queue = [
      { data: null, error: { message: "relation ride_reports does not exist", code: "42P01" } },
      { data: [], error: null },
      { data: [], error: null },
    ];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow("does not exist");
  });

  it("vazio provado continua vazio, sem lancar", async () => {
    store.queue = [
      { data: [], error: null },
      { data: [], error: null },
      { data: [], error: null },
    ];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).resolves.toEqual({ reportsMade: [], reportsReceived: [] });
  });

  it("erro ao resolver nomes propaga — sem reporter_name inventado", async () => {
    store.queue = [
      { data: [row()], error: null },
      { data: [], error: null },
      { data: [], error: null },
    ];
    store.namesError = new Error("profiles indisponivel");
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow("profiles indisponivel");
  });

  it("denunciante nao resolvido e null; resolvido mantem o nome real", async () => {
    store.queue = [
      { data: [row(), row({ id: "r2", reporter_profile_id: "reporter-2" })], error: null },
      { data: [], error: null },
      { data: [], error: null },
    ];
    store.names = [{ id: "reporter-2", name: "Maria" }];
    const { reportsMade } = await AdminUserDetailService.loadRideReports("user-1");
    expect(reportsMade.map((r) => r.reporter_name)).toEqual(expect.arrayContaining([null, "Maria"]));
    expect(reportsMade).toHaveLength(2);
  });
});
