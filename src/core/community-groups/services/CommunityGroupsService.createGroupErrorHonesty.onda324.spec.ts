import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 324B — createGroup não engole a recusa em `null`: validação do
// portão (mensagem PT específica), erro do servidor e insert sem
// confirmação propagam; sucesso só com a linha criada.

const insertResult: { current: { data: unknown; error: unknown } } = {
  current: { data: null, error: null },
};
const insertCalls: unknown[] = [];

const fakeGroup = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Avisos da Santa Cruz",
  description: "Comunicados do bairro",
  category: "avisos",
  members_count: 1,
  created_at: "2026-01-01T00:00:00Z",
  created_by: "profile-1",
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      insert: (payload: unknown) => {
        insertCalls.push(payload);
        return {
          select: () => ({
            single: () => Promise.resolve(insertResult.current),
          }),
        };
      },
    }),
    rpc: vi.fn(),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "profile-1" })),
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import { CommunityGroupsService } from "./CommunityGroupsService";

const VALID = {
  name: "Avisos da Santa Cruz",
  description: "Comunicados do bairro",
  category: "avisos",
  location_id: "22222222-2222-4222-8222-222222222222",
};

describe("CommunityGroupsService.createGroup — erro ≠ null (onda 324B)", () => {
  beforeEach(() => {
    insertCalls.length = 0;
    insertResult.current = { data: fakeGroup, error: null };
  });

  it("sucesso real devolve o grupo criado", async () => {
    await expect(CommunityGroupsService.createGroup(VALID)).resolves.toMatchObject({
      id: fakeGroup.id,
      members_count: 1,
    });
    expect(insertCalls).toHaveLength(1);
  });

  it("recusa do servidor propaga (não vira null genérico)", async () => {
    insertResult.current = {
      data: null,
      error: { message: "new row violates row-level security policy", code: "42501" },
    };
    await expect(CommunityGroupsService.createGroup(VALID)).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("insert sem linha e sem erro rejeita como não confirmado", async () => {
    insertResult.current = { data: null, error: null };
    await expect(CommunityGroupsService.createGroup(VALID)).rejects.toThrow(
      /não confirm/i,
    );
  });

  it("validação do portão propaga a mensagem específica sem gravar", async () => {
    await expect(
      CommunityGroupsService.createGroup({ ...VALID, name: "   " }),
    ).rejects.toThrow(/obrigatório/i);
    expect(insertCalls).toHaveLength(0);
  });
});
