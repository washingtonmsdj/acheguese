import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 295A (admin-usuarios): listByDriverProfile engolia qualquer
// erro (inclusive tabela ausente) e devolvia [] — o painel afirmava
// "sem historico" e caia no fallback sintetico de suspensao como se
// nao houvesse eventos reais. Sem range, truncava em 1000. E o
// hydrate inventava admin_name="Admin" em erro/perfil ausente/sem
// admin, atribuindo a decisao a um autor nao confirmado.

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  rows: [] as Row[],
  queries: 0,
  errorOnQuery: null as number | null,
  error: null as { message: string; code?: string } | null,
  getProfilesByIds: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: h.rpc,
    from: () => {
      let driverProfileId: unknown;
      let range: [number, number] | null = null;
      const builder = {
        select: () => builder,
        eq: (_column: string, value: unknown) => {
          driverProfileId = value;
          return builder;
        },
        order: () => builder,
        range: (from: number, to: number) => {
          range = [from, to];
          return builder;
        },
        then: (
          resolve: (value: { data: Row[] | null; error: unknown }) => void,
        ) => {
          h.queries += 1;
          if (h.errorOnQuery === h.queries) {
            resolve({ data: null, error: h.error });
            return;
          }
          const filtered = h.rows.filter(
            (row) => row.driver_profile_id === driverProfileId,
          );
          resolve({
            data: range ? filtered.slice(range[0], range[1] + 1) : filtered,
            error: null,
          });
        },
      };
      return builder;
    },
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: h.getProfilesByIds },
}));

import { DriverModerationEventsService } from "./DriverModerationEventsService";

function event(overrides: Row = {}): Row {
  return {
    id: "evt-1",
    driver_profile_id: "driver-1",
    admin_profile_id: "admin-1",
    action: "suspended",
    reason: "motivo",
    metadata: {},
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("DriverModerationEventsService.listByDriverProfile (onda 295A)", () => {
  beforeEach(() => {
    h.rows = [];
    h.queries = 0;
    h.errorOnQuery = null;
    h.error = null;
    h.getProfilesByIds.mockReset().mockResolvedValue([]);
    h.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  });

  it("erro de leitura rejeita — nunca [] (inclusive tabela ausente)", async () => {
    h.errorOnQuery = 1;
    h.error = { message: 'relation "driver_moderation_events" does not exist', code: "42P01" };
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).rejects.toMatchObject({ code: "42P01" });
  });

  it("pagina ate esgotar alem de 1000 eventos", async () => {
    h.rows = Array.from({ length: 1005 }, (_, i) =>
      event({ id: `evt-${i}`, admin_profile_id: null }),
    );
    const events =
      await DriverModerationEventsService.listByDriverProfile("driver-1");
    expect(events).toHaveLength(1005);
    expect(h.queries).toBe(2);
    expect(h.getProfilesByIds).not.toHaveBeenCalled();
  });

  it("erro na segunda pagina rejeita sem lista parcial", async () => {
    h.rows = Array.from({ length: 1005 }, (_, i) =>
      event({ id: `evt-${i}`, admin_profile_id: null }),
    );
    h.errorOnQuery = 2;
    h.error = { message: "boom" };
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).rejects.toMatchObject({ message: "boom" });
  });

  it("vazio confirmado segue [] sem consultar perfis", async () => {
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).resolves.toEqual([]);
    expect(h.getProfilesByIds).not.toHaveBeenCalled();
  });

  it("nome real do admin; ausente/sem nome/sem admin nao inventa 'Admin'", async () => {
    h.rows = [
      event({ id: "evt-1", admin_profile_id: "admin-1" }),
      event({ id: "evt-2", admin_profile_id: "admin-sumiu" }),
      event({ id: "evt-3", admin_profile_id: "admin-sem-nome" }),
      event({ id: "evt-4", admin_profile_id: null }),
    ];
    h.getProfilesByIds.mockResolvedValue([
      { id: "admin-1", name: "  Maria Admin  " },
      { id: "admin-sem-nome", name: "   " },
    ]);
    const events =
      await DriverModerationEventsService.listByDriverProfile("driver-1");
    expect(events.map((e) => e.admin_name)).toEqual([
      "Maria Admin",
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("erro ao hidratar nomes propaga em vez de atribuir 'Admin'", async () => {
    h.rows = [event()];
    h.getProfilesByIds.mockRejectedValue(new Error("profiles down"));
    await expect(
      DriverModerationEventsService.listByDriverProfile("driver-1"),
    ).rejects.toThrow("profiles down");
  });

  it("id em branco rejeita sem consultar", async () => {
    await expect(
      DriverModerationEventsService.listByDriverProfile("   "),
    ).rejects.toThrow(/obrigatorio/);
    expect(h.queries).toBe(0);
  });
});

describe("DriverModerationEventsService.createEvent (onda 295A)", () => {
  beforeEach(() => {
    h.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  });

  it("id em branco rejeita antes da RPC", async () => {
    await expect(
      DriverModerationEventsService.createEvent({
        driverProfileId: "  ",
        action: "suspended",
        reason: "motivo",
      }),
    ).rejects.toThrow(/obrigatorio/);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("normaliza id/motivo; motivo em branco vira null p/ a RPC decidir", async () => {
    await DriverModerationEventsService.createEvent({
      driverProfileId: " driver-1 ",
      action: "suspended",
      reason: "   ",
    });
    expect(h.rpc).toHaveBeenCalledWith("append_driver_moderation_event", {
      p_driver_profile_id: "driver-1",
      p_action: "suspended",
      p_reason: null,
      p_metadata: {},
    });
  });
});
