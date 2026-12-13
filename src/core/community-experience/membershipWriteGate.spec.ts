import { readFileSync } from "node:fs";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 24 — portão de escrita da participação em comunidade
// (CommunityMembershipService.requestMembership/deleteOwnMembership).
//
// A auditoria: os dois métodos eram a fronteira exportada do módulo e
// não julgavam nada — community_id/profile_id/membership_id crus iam
// pro repositório e um id malformado só morria no erro cru do Postgres
// (22P02), engolido em silêncio (a repository volta null/false). O
// contrato é o que o sistema já declara: colunas UUID com FK de
// 20260708215101 e os campos que o trigger de 20260713123000
// sobrescreve no INSERT (user_id/role/status/join_method/metadata são
// do servidor — o portão devolve objeto limpo só com os ids julgados).

const mocks = vi.hoisted(() => ({
  requestMembership: vi.fn(),
  findByCommunityAndProfile: vi.fn(),
  deleteOwnMembership: vi.fn(),
}));

vi.mock(
  "@/core/community-experience/repositories/CommunityMembershipRepository",
  () => ({
    CommunityMembershipRepository: {
      findByCommunityAndProfile: mocks.findByCommunityAndProfile,
      requestMembership: mocks.requestMembership,
      deleteOwnMembership: mocks.deleteOwnMembership,
    },
  }),
);

import {
  assertValidCommunityMembershipId,
  assertValidMembershipCommunityId,
  assertValidMembershipProfileId,
  sanitizeCommunityMembershipRequestInput,
} from "./membershipWriteGate";
import { CommunityMembershipService } from "@/core/community-experience/services/CommunityMembershipService";
import { isPersistedCommunityId } from "@/core/community-experience/types";
import type { CommunityMembershipRequestInput } from "@/core/community-experience/types";

const COMMUNITY_ID = "11111111-1111-4111-8111-111111111111";
const PROFILE_ID = "22222222-2222-4222-8222-222222222222";
const MEMBERSHIP_ID = "33333333-3333-4333-8333-333333333333";

describe("membershipWriteGate — puros", () => {
  it("community_id é julgado pelo juiz do próprio módulo (isPersistedCommunityId)", () => {
    expect(assertValidMembershipCommunityId(COMMUNITY_ID)).toBe(COMMUNITY_ID);
    expect(isPersistedCommunityId(COMMUNITY_ID)).toBe(true);
    for (const dirty of ["community-1", "", "not-a-uuid", null, undefined, 42]) {
      expect(() => assertValidMembershipCommunityId(dirty)).toThrow(
        "Comunidade da participação inválida.",
      );
    }
  });

  it("profile_id e membership_id precisam ser UUID (colunas UUID com FK)", () => {
    expect(assertValidMembershipProfileId(PROFILE_ID)).toBe(PROFILE_ID);
    expect(assertValidCommunityMembershipId(MEMBERSHIP_ID)).toBe(MEMBERSHIP_ID);
    for (const dirty of ["profile-1", "", "xyz", null, undefined]) {
      expect(() => assertValidMembershipProfileId(dirty)).toThrow(
        "Perfil da participação inválido.",
      );
      expect(() => assertValidCommunityMembershipId(dirty)).toThrow(
        "Participação inválida.",
      );
    }
  });

  it("contrato do banco: ids são UUID NOT NULL com FK (20260708215101)", () => {
    const migration = readFileSync(
      "supabase/migrations/20260708215101_create_community_memberships_ssot.sql",
      "utf8",
    );
    expect(migration).toContain(
      "community_id UUID NOT NULL REFERENCES public.territory_communities(id)",
    );
    expect(migration).toContain(
      "profile_id UUID NOT NULL REFERENCES public.profiles(id)",
    );
    expect(migration).toContain(
      "user_id UUID NOT NULL REFERENCES auth.users(id)",
    );
  });

  it("campos do servidor: o trigger do INSERT sobrescreve user_id/role/status/join_method/metadata (20260713123000)", () => {
    const hardening = readFileSync(
      "supabase/migrations/20260713123000_harden_community_membership_runtime.sql",
      "utf8",
    );
    expect(hardening).toContain("NEW.user_id := v_actor_user_id;");
    expect(hardening).toContain("NEW.role := 'member';");
    expect(hardening).toContain("NEW.status := 'pending';");
    expect(hardening).toContain("NEW.join_method := 'open';");
    expect(hardening).toContain("NEW.metadata := '{}'::jsonb;");
  });

  it("sanitize devolve objeto limpo só com os ids julgados (chave extra não atravessa)", () => {
    const dirty = {
      communityId: COMMUNITY_ID,
      profileId: PROFILE_ID,
      role: "owner",
      status: "active",
      user_id: "99999999-9999-4999-8999-999999999999",
    } as unknown as CommunityMembershipRequestInput;
    expect(sanitizeCommunityMembershipRequestInput(dirty)).toEqual({
      communityId: COMMUNITY_ID,
      profileId: PROFILE_ID,
    });
  });
});

describe("membershipWriteGate — comportamento no serviço", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("input válido chega ao repositório com os ids julgados", async () => {
    const record = { id: MEMBERSHIP_ID };
    mocks.requestMembership.mockResolvedValue(record);

    await expect(
      CommunityMembershipService.requestMembership({
        communityId: COMMUNITY_ID,
        profileId: PROFILE_ID,
      }),
    ).resolves.toBe(record);
    expect(mocks.requestMembership).toHaveBeenCalledWith({
      communityId: COMMUNITY_ID,
      profileId: PROFILE_ID,
    });
  });

  it("community_id sujo volta null sem chamar o repositório", async () => {
    await expect(
      CommunityMembershipService.requestMembership({
        communityId: "community-1",
        profileId: PROFILE_ID,
      }),
    ).resolves.toBeNull();
    expect(mocks.requestMembership).not.toHaveBeenCalled();
  });

  it("profile_id sujo volta null sem chamar o repositório", async () => {
    await expect(
      CommunityMembershipService.requestMembership({
        communityId: COMMUNITY_ID,
        profileId: "profile-1",
      }),
    ).resolves.toBeNull();
    expect(mocks.requestMembership).not.toHaveBeenCalled();
  });

  it("deleteOwnMembership com id válido delega; com id sujo volta false sem delegar", async () => {
    mocks.deleteOwnMembership.mockResolvedValue(true);
    await expect(
      CommunityMembershipService.deleteOwnMembership(MEMBERSHIP_ID),
    ).resolves.toBe(true);
    expect(mocks.deleteOwnMembership).toHaveBeenCalledWith(MEMBERSHIP_ID);

    await expect(
      CommunityMembershipService.deleteOwnMembership("membership-1"),
    ).resolves.toBe(false);
    expect(mocks.deleteOwnMembership).toHaveBeenCalledTimes(1);
  });
});
