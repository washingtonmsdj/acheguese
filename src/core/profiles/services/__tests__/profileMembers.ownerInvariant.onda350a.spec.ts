import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  results: [] as Array<{ data: unknown; error: unknown }>,
  mutations: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in"]) b[m] = vi.fn(() => b);
      for (const m of ["insert", "update", "delete"]) {
        b[m] = vi.fn(() => {
          state.mutations.push(m);
          return b;
        });
      }
      const next = () =>
        state.results.shift() ?? { data: null, error: null };
      b.single = vi.fn(async () => next());
      b.maybeSingle = vi.fn(async () => next());
      b.then = (r: (v: { data: unknown; error: unknown }) => unknown) =>
        Promise.resolve(next()).then(r);
      return b;
    }),
    rpc: vi.fn(async () => ({ data: null, error: null })),
  },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn(async () => ({ id: "actor-1" })) },
}));
vi.mock("@/core/profiles/services/ProfileRpcService", () => ({
  ProfileRpcService: {
    inviteMemberByEmail: vi.fn(async () => ({ success: true })),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { ProfileMembersService } from "@/core/profiles/services/multi-profile/profileMembersService";

describe("onda350a empresas2: owner só muda via transferência", () => {
  beforeEach(() => {
    state.results = [];
    state.mutations = [];
  });

  it("addMember não cria um segundo owner", async () => {
    const r = await ProfileMembersService.addMember("profile-1", "user-2", "owner");
    expect(r.success).toBe(false);
    expect(state.mutations).toEqual([]);
  });

  it("updateMemberRole não promove a owner nem rebaixa o owner atual", async () => {
    const promote = await ProfileMembersService.updateMemberRole(
      "profile-1",
      "user-2",
      "owner",
    );
    expect(promote.success).toBe(false);

    state.results = [{ data: { role: "owner" }, error: null }];
    const demote = await ProfileMembersService.updateMemberRole(
      "profile-1",
      "user-1",
      "admin",
    );
    expect(demote.success).toBe(false);
    expect(state.mutations).toEqual([]);
  });

  it("removeMember não remove o owner; gestor continua removível", async () => {
    state.results = [{ data: { role: "owner" }, error: null }];
    const blocked = await ProfileMembersService.removeMember("profile-1", "user-1");
    expect(blocked.success).toBe(false);
    expect(state.mutations).toEqual([]);

    state.results = [
      { data: { role: "admin" }, error: null },
      { data: [{ profile_id: "profile-1" }], error: null },
    ];
    const removed = await ProfileMembersService.removeMember("profile-1", "user-2");
    expect(removed.success).toBe(true);
    expect(state.mutations).toEqual(["delete"]);
  });

  it("convite não concede owner e role fora do contrato é recusada", async () => {
    const invite = await ProfileMembersService.inviteMemberByEmail(
      "profile-1",
      "pessoa@exemplo.com",
      "owner",
    );
    expect(invite.success).toBe(false);

    const bogus = await ProfileMembersService.addMember(
      "profile-1",
      "user-2",
      "superadmin" as never,
    );
    expect(bogus.success).toBe(false);
    expect(state.mutations).toEqual([]);
  });
});
