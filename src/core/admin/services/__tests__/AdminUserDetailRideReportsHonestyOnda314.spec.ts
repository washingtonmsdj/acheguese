import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 314A — detalhe do usuário (admin): denúncias de corrida.
// Antes: qualquer erro de leitura (inclusive tabela ausente) e
// payload null viravam [] — "Nenhum report recebido/feito" sem
// nada ter sido lido; linha duplicada/sem id/sem data passava e
// data ausente era inventada como "agora".

type Page = { data: unknown; error: unknown };

const state = vi.hoisted(() => ({
  pagesByQuery: [] as Page[][],
  queryIndex: 0,
  names: [] as Array<{ id: string; name: string }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const pages = state.pagesByQuery[state.queryIndex++] ?? [
        { data: [], error: null },
      ];
      let pageIndex = 0;
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "neq", "order", "range"]) {
        builder[m] = () => builder;
      }
      builder.then = (
        resolve: (v: Page) => unknown,
        reject?: (e: unknown) => unknown,
      ) =>
        Promise.resolve(pages[Math.min(pageIndex++, pages.length - 1)]).then(
          resolve,
          reject,
        );
      return builder;
    },
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfilesByIds: async () => state.names,
  },
}));

vi.mock("@/core/admin/services/AdminDriverDetailReadService", () => ({
  AdminDriverDetailReadService: { get: async () => null },
}));

vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: { listByDriverProfile: async () => [] },
}));

import { AdminUserDetailService } from "@/core/admin/services/AdminUserDetailService";

function row(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    title: "Denuncia",
    description: "Descricao",
    severity: "high",
    status: "pending",
    created_at: "2026-01-01T00:00:00.000Z",
    reported_at: "2026-01-01T00:00:00.000Z",
    reporter_profile_id: "reporter-1",
    ...overrides,
  };
}

const empty: Page = { data: [], error: null };

beforeEach(() => {
  state.pagesByQuery = [[empty], [empty], [empty]];
  state.queryIndex = 0;
  state.names = [{ id: "reporter-1", name: "Repórter" }];
});

describe("loadRideReports — erro≠vazio (onda 314A)", () => {
  it("leitura vazia concluída devolve listas vazias", async () => {
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).resolves.toEqual({ reportsMade: [], reportsReceived: [] });
  });

  it("erro em uma das consultas lança, não vira 'nenhum report'", async () => {
    state.pagesByQuery = [
      [empty],
      [{ data: null, error: { code: "57014", message: "timeout" } }],
      [empty],
    ];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toMatchObject({ code: "57014" });
  });

  it("tabela ausente é erro real, não lista vazia (sem legado)", async () => {
    state.pagesByQuery = [
      [{ data: null, error: { code: "42P01", message: "relation does not exist" } }],
      [empty],
      [empty],
    ];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toMatchObject({ code: "42P01" });
  });

  it("payload null sem erro lança", async () => {
    state.pagesByQuery = [[{ data: null, error: null }], [empty], [empty]];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow(/sem payload/);
  });

  it("userId vazio rejeita antes de ler", async () => {
    await expect(
      AdminUserDetailService.loadRideReports("  "),
    ).rejects.toThrow(/userId vazio/);
    expect(state.queryIndex).toBe(0);
  });
});

describe("loadRideReports — ack das linhas (onda 314A)", () => {
  it("denúncia duplicada na mesma lista lança", async () => {
    state.pagesByQuery = [
      [{ data: [row("r1"), row("r1")], error: null }],
      [empty],
      [empty],
    ];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow(/duplicada/);
  });

  it("linha sem id válido lança", async () => {
    state.pagesByQuery = [
      [{ data: [row("")], error: null }],
      [empty],
      [empty],
    ];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow(/sem id/);
  });

  it("denúncia sem data válida lança em vez de inventar 'agora'", async () => {
    state.pagesByQuery = [
      [
        {
          data: [row("r1", { reported_at: null, created_at: null })],
          error: null,
        },
      ],
      [empty],
      [empty],
    ];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow(/sem data/);
  });

  it("mesma denúncia recebida como passageiro e motorista conta uma vez", async () => {
    state.pagesByQuery = [
      [empty],
      [{ data: [row("r1")], error: null }],
      [{ data: [row("r1")], error: null }],
    ];
    const { reportsReceived } =
      await AdminUserDetailService.loadRideReports("user-1");
    expect(reportsReceived).toHaveLength(1);
    expect(reportsReceived[0].reporter_name).toBe("Repórter");
  });

  it("nome de perfil não solicitado não entra no mapa", async () => {
    state.names = [{ id: "outro", name: "Intruso" }];
    state.pagesByQuery = [
      [{ data: [row("r1")], error: null }],
      [empty],
      [empty],
    ];
    const { reportsMade } =
      await AdminUserDetailService.loadRideReports("user-1");
    expect(reportsMade[0].reporter_name).toBeNull();
    expect(reportsMade[0].reporter_name).not.toBe("Intruso");
  });
});
