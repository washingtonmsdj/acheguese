import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null, error: null } as { data: unknown; error: unknown },
  calls: [] as Array<[string, ...unknown[]]>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn((table: string) => {
      state.calls.push(["from", table]);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in"]) {
        b[m] = vi.fn((...args: unknown[]) => {
          state.calls.push([m, ...args]);
          return b;
        });
      }
      b.then = (r: (v: { data: unknown; error: unknown }) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
  },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => null) },
}));

vi.mock("../ProfileRpcService", () => ({ ProfileRpcService: {} }));

import { ProfileMembersService } from "../multi-profile/profileMembersService";

describe("onda351a empresas2: getProfileMemberCounts só ativos provados", () => {
  beforeEach(() => {
    state.calls = [];
    state.result = { data: [], error: null };
  });

  it("conta só is_active === true e filtra is_active na query", async () => {
    state.result = {
      data: [
        { profile_id: "p1", is_active: true },
        { profile_id: "p1", is_active: true },
        { profile_id: "p1", is_active: false },
        { profile_id: "p2", is_active: null },
        { profile_id: "p2" },
        { profile_id: "fora-do-pedido", is_active: true },
      ],
      error: null,
    };

    const result = await ProfileMembersService.getProfileMemberCounts([
      "p1",
      "p2",
      "p1",
    ]);

    expect(result.success).toBe(true);
    expect(result.data).toEqual(new Map([["p1", 2]]));
    expect(state.calls).toContainEqual(["eq", "is_active", true]);
    expect(state.calls).toContainEqual(["in", "profile_id", ["p1", "p2"]]);
  });

  it("erro de leitura não vira contagem zero", async () => {
    state.result = { data: null, error: { message: "boom" } };

    const result = await ProfileMembersService.getProfileMemberCounts(["p1"]);

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
  });

  it("data ausente sem erro não prova zero membros", async () => {
    state.result = { data: null, error: null };

    const result = await ProfileMembersService.getProfileMemberCounts(["p1"]);

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
  });

  it("lista vazia confirmada é zero provado; sem ids não consulta", async () => {
    const empty = await ProfileMembersService.getProfileMemberCounts(["p1"]);
    expect(empty).toEqual({ success: true, data: new Map() });

    state.calls = [];
    const none = await ProfileMembersService.getProfileMemberCounts([]);
    expect(none).toEqual({ success: true, data: new Map() });
    expect(state.calls).toEqual([]);
  });
});
