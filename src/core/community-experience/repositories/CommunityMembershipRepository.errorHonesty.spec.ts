import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 289B (Comunidade, pacote pre-flip) — participacao: erro !=
// nao-membro. Antes, falha de leitura virava null e o useCommunityAccess
// oferecia "Pedir entrada" a quem ja era membro (fail-open); falha no
// insert/delete virava null/false indistinguivel de "nada aconteceu".
// Irmao do CommunityExperienceRepository (287B/288B, lane Busca).
// Sem flip de modulo: so erro != vazio. Ausencia real continua null/false.

const db = vi.hoisted(() => ({
  queue: [] as Array<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "insert", "delete"]) {
        query[method] = () => query;
      }
      query.maybeSingle = () =>
        Promise.resolve(db.queue.shift() ?? { data: null, error: null });
      query.then = (
        resolve: (value: { data: unknown; error: unknown }) => void,
      ) => resolve(db.queue.shift() ?? { data: null, error: null });
      return query;
    },
  },
}));

import { CommunityMembershipRepository } from "./CommunityMembershipRepository";

const COMMUNITY_ID = "11111111-1111-4111-8111-111111111111";
const PROFILE_ID = "22222222-2222-4222-8222-222222222222";
const MEMBERSHIP = { id: "33333333-3333-4333-8333-333333333333" };

beforeEach(() => {
  db.queue = [];
});

describe("CommunityMembershipRepository — erro nao vira nao-membro", () => {
  it("find: erro de leitura rejeita, nunca resolve null", async () => {
    db.queue = [{ data: null, error: { message: "membership boom" } }];
    await expect(
      CommunityMembershipRepository.findByCommunityAndProfile(
        COMMUNITY_ID,
        PROFILE_ID,
      ),
    ).rejects.toMatchObject({ message: "membership boom" });
  });

  it("find: ausencia real continua null", async () => {
    db.queue = [{ data: null, error: null }];
    await expect(
      CommunityMembershipRepository.findByCommunityAndProfile(
        COMMUNITY_ID,
        PROFILE_ID,
      ),
    ).resolves.toBeNull();
  });

  it("request: erro de insert (nao-duplicado) rejeita", async () => {
    db.queue = [{ data: null, error: { message: "insert boom" } }];
    await expect(
      CommunityMembershipRepository.requestMembership({
        communityId: COMMUNITY_ID,
        profileId: PROFILE_ID,
      }),
    ).rejects.toMatchObject({ message: "insert boom" });
  });

  it("request: insert sem linha e sem erro (RLS) rejeita, nunca null", async () => {
    db.queue = [{ data: null, error: null }];
    await expect(
      CommunityMembershipRepository.requestMembership({
        communityId: COMMUNITY_ID,
        profileId: PROFILE_ID,
      }),
    ).rejects.toThrow("community_membership_request_not_persisted");
  });

  it("request: duplicado devolve a participacao existente", async () => {
    db.queue = [
      { data: null, error: { message: "duplicate key", code: "23505" } },
      { data: MEMBERSHIP, error: null },
    ];
    await expect(
      CommunityMembershipRepository.requestMembership({
        communityId: COMMUNITY_ID,
        profileId: PROFILE_ID,
      }),
    ).resolves.toMatchObject(MEMBERSHIP);
  });

  it("delete: erro rejeita; zero linhas continua false; linha apagada true", async () => {
    db.queue = [{ data: null, error: { message: "delete boom" } }];
    await expect(
      CommunityMembershipRepository.deleteOwnMembership(MEMBERSHIP.id),
    ).rejects.toMatchObject({ message: "delete boom" });

    db.queue = [{ data: [], error: null }];
    await expect(
      CommunityMembershipRepository.deleteOwnMembership(MEMBERSHIP.id),
    ).resolves.toBe(false);

    db.queue = [{ data: [{ id: MEMBERSHIP.id }], error: null }];
    await expect(
      CommunityMembershipRepository.deleteOwnMembership(MEMBERSHIP.id),
    ).resolves.toBe(true);
  });

  it("hook fail-closed: canRequestMembership exige leitura sem erro e expoe retry", () => {
    const hook = readFileSync(
      "src/core/community-experience/access/useCommunityAccess.ts",
      "utf8",
    );
    expect(hook).toContain("!membershipQuery.isError");
    expect(hook).toContain("membershipError");
    expect(hook).toContain("refreshMembership");
    const gate = readFileSync(
      "src/core/community-experience/access/CommunityPortalGate.tsx",
      "utf8",
    );
    expect(gate).toContain("access.membershipError");
    expect(gate).toContain("Tentar novamente");
  });
});
