import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 295B Mobilidade: historico de moderacao nao inventa autor
// nem vazio. Antes: hydrateAdminNames afirmava admin_name "Admin"
// em erro de leitura, sem admin e com nome ausente;
// listByDriverProfile devolvia [] em qualquer erro (inclusive
// tabela ausente) e truncava no teto de 1000 do PostgREST.

const h = vi.hoisted(() => ({
  pages: [] as Array<{ data: unknown; error: unknown }>,
  ranges: [] as Array<[number, number]>,
  getProfilesByIds: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "order"]) {
        builder[m] = () => builder;
      }
      builder.range = (from: number, to: number) => {
        h.ranges.push([from, to]);
        return Promise.resolve(h.pages.shift() ?? { data: [], error: null });
      };
      return builder;
    },
    rpc: vi.fn(),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: h.getProfilesByIds },
}));

import { DriverModerationEventsService } from "../DriverModerationEventsService";

const event = (over: Record<string, unknown> = {}) => ({
  id: "evt-1",
  driver_profile_id: "driver-1",
  admin_profile_id: "admin-1",
  action: "suspended",
  reason: "motivo",
  metadata: {},
  created_at: "2026-12-01T00:00:00.000Z",
  ...over,
});

beforeEach(() => {
  h.pages = [];
  h.ranges = [];
  h.getProfilesByIds.mockReset();
});

describe("listByDriverProfile — erro != vazio, autor != inventado (295B)", () => {
  it("erro de leitura propaga, nao vira historico vazio", async () => {
    const failure = { code: "42501", message: "permission denied" };
    h.pages = [{ data: null, error: failure }];
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).rejects.toBe(failure);
  });

  it("tabela ausente e erro de schema, nao vazio comprovado", async () => {
    const failure = { code: "42P01", message: "relation does not exist" };
    h.pages = [{ data: null, error: failure }];
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).rejects.toBe(failure);
  });

  it("payload null sem erro lanca", async () => {
    h.pages = [{ data: null, error: null }];
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).rejects.toThrow(/payload nulo/);
  });

  it("falha ao resolver nome do admin propaga, sem afirmar 'Admin'", async () => {
    h.pages = [{ data: [event()], error: null }];
    h.getProfilesByIds.mockRejectedValue(new Error("rede caiu"));
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).rejects.toThrow("rede caiu");
  });

  it("nome real e usado; perfil sem nome e evento sem admin ficam sem admin_name", async () => {
    h.pages = [
      {
        data: [
          event({ id: "a", admin_profile_id: "admin-1" }),
          event({ id: "b", admin_profile_id: "admin-2" }),
          event({ id: "c", admin_profile_id: null }),
        ],
        error: null,
      },
    ];
    h.getProfilesByIds.mockResolvedValue([
      { id: "admin-1", name: "Maria Moderadora" },
      { id: "admin-2", name: "  " },
    ]);
    const result =
      await DriverModerationEventsService.listByDriverProfile("driver-1");
    expect(result.map((e) => e.admin_name)).toEqual([
      "Maria Moderadora",
      undefined,
      undefined,
    ]);
  });

  it("vazio comprovado continua [] sem consultar perfis", async () => {
    h.pages = [{ data: [], error: null }];
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).resolves.toEqual([]);
    expect(h.getProfilesByIds).not.toHaveBeenCalled();
  });

  it("pagina alem do teto de 1000 ate esgotar", async () => {
    const full = Array.from({ length: 1000 }, (_, i) =>
      event({ id: `evt-${i}`, admin_profile_id: null }),
    );
    h.pages = [
      { data: full, error: null },
      { data: [event({ id: "evt-last", admin_profile_id: null })], error: null },
    ];
    const result =
      await DriverModerationEventsService.listByDriverProfile("driver-1");
    expect(result).toHaveLength(1001);
    expect(result[1000].id).toBe("evt-last");
    expect(h.ranges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });
});
