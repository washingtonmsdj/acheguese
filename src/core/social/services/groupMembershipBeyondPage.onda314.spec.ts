import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 314B — membro além da página de 50 não é "não-membro".
// isMember/userRole derivavam de getGroupMembers (limit 50, joined_at
// asc): quem entrou depois dos 50 primeiros perdia papel e postagem.
// Membership agora é a linha própria; erro relança (falha != ausência).

const state = {
  membership: { data: { role: "moderator" } as { role: string } | null, error: null as { code?: string; message?: string } | null },
  members: [] as Array<Record<string, unknown>>,
  eqCalls: [] as Array<[string, unknown]>,
  limitCalls: [] as number[],
  rangeCalls: [] as Array<[number, number]>,
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = (column: string, value: unknown) => {
        state.eqCalls.push([column, value]);
        return builder;
      };
      builder.order = () => builder;
      builder.limit = (count: number) => {
        state.limitCalls.push(count);
        return builder;
      };
      builder.range = (from: number, to: number) => {
        state.rangeCalls.push([from, to]);
        return builder;
      };
      builder.maybeSingle = () => Promise.resolve(state.membership);
      builder.then = (
        onFulfilled: (value: { data: unknown; error: null }) => unknown,
      ) =>
        Promise.resolve({ data: state.members, error: null }).then(onFulfilled);
      return builder;
    },
    rpc: () => Promise.resolve({ data: null, error: null }),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "p51" })),
  },
}));

import { SocialGroupInteractionsService } from "./SocialGroupInteractionsService";
import { GroupService } from "./GroupService";

describe("getOwnGroupMembership (onda 314B)", () => {
  beforeEach(() => {
    state.membership = { data: { role: "moderator" }, error: null };
    state.eqCalls = [];
    state.limitCalls = [];
    state.rangeCalls = [];
    state.members = [];
  });

  it("devolve o papel da linha própria, filtrando grupo+profile", async () => {
    await expect(
      SocialGroupInteractionsService.getOwnGroupMembership("g1"),
    ).resolves.toEqual({ role: "moderator" });
    expect(state.eqCalls).toContainEqual(["group_id", "g1"]);
    expect(state.eqCalls).toContainEqual(["member_profile_id", "p51"]);
  });

  it("sem linha = não-membro (null), sem inventar papel", async () => {
    state.membership = { data: null, error: null };
    await expect(
      SocialGroupInteractionsService.getOwnGroupMembership("g1"),
    ).resolves.toBeNull();
  });

  it("erro de leitura relança, nunca vira não-membro", async () => {
    state.membership = {
      data: null,
      error: { code: "42501", message: "permission denied" },
    };
    await expect(
      SocialGroupInteractionsService.getOwnGroupMembership("g1"),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("GroupService repassa o limit pedido à consulta (não trava em 50)", async () => {
    state.members = Array.from({ length: 80 }, (_, index) => ({
      id: `m${index}`,
      group_id: "g1",
      member_profile_id: `p${index}`,
      role: "member",
      joined_at: "2026-01-01T00:00:00Z",
      profile: null,
    }));
    const members = await GroupService.getGroupMembers("g1", 80);
    // Paginação por range (onda 335B): janela [0, 79], sem travar em 50.
    expect(state.rangeCalls).toContainEqual([0, 79]);
    expect(members).toHaveLength(80);
  });
});
