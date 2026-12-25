import { beforeEach, describe, expect, it, vi } from "vitest";

const isAdmin = vi.fn();
const getAccessibleProfileById = vi.fn();
const getActiveRoleResult = vi.fn();
const maybeSingle = vi.fn();

vi.mock("@/core/authorization/services/RoleService", () => ({
  RoleService: { isAdmin: (...args: unknown[]) => isAdmin(...args) },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfileById: (...args: unknown[]) =>
      getAccessibleProfileById(...args),
  },
}));
vi.mock(
  "@/core/profiles/services/multi-profile/profileMembersService",
  () => ({
    ProfileMembersService: {
      getActiveRoleResult: (...args: unknown[]) => getActiveRoleResult(...args),
    },
  }),
);
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => maybeSingle() }) }),
    }),
  },
}));

import { VagasPublishPermissionService } from "../VagasPublishPermissionService";

const input = {
  userId: "user-1",
  activeProfileId: "profile-1",
  activeLocationId: "loc-1",
};
const businessProfile = {
  profile_type: "business",
  user_id: "user-1",
};
const activeBusiness = {
  data: {
    id: "biz-1",
    business_name: "Empresa",
    status: "active",
    can_post_vagas: true,
  },
  error: null,
};

describe("VagasPublishPermissionService — UNKNOWN honesto com retry (onda 294B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isAdmin.mockResolvedValue(false);
    getAccessibleProfileById.mockResolvedValue(businessProfile);
    maybeSingle.mockResolvedValue(activeBusiness);
  });

  it("libera pelo caminho da empresa com retryable=false", async () => {
    const result = await VagasPublishPermissionService.evaluate(input);
    expect(result).toMatchObject({ canPublish: true, retryable: false });
  });

  it("falha ao ler business_data é UNKNOWN retryable, nunca bloqueio definitivo", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: "boom" } });
    const result = await VagasPublishPermissionService.evaluate(input);
    expect(result).toMatchObject({
      canPublish: false,
      reason: "UNKNOWN",
      retryable: true,
    });
    expect(result.message).toContain("Tente novamente");
  });

  it("perfil ilegível e role ilegível também são UNKNOWN retryable", async () => {
    getAccessibleProfileById.mockResolvedValue(null);
    await expect(
      VagasPublishPermissionService.evaluate(input),
    ).resolves.toMatchObject({ reason: "UNKNOWN", retryable: true });

    getAccessibleProfileById.mockResolvedValue({
      profile_type: "business",
      user_id: "outro",
    });
    getActiveRoleResult.mockResolvedValue({ success: false, error: "boom" });
    await expect(
      VagasPublishPermissionService.evaluate(input),
    ).resolves.toMatchObject({ reason: "UNKNOWN", retryable: true });
  });

  it("negativa definitiva não é retryable", async () => {
    getAccessibleProfileById.mockResolvedValue({
      profile_type: "personal",
      user_id: "user-1",
    });
    const result = await VagasPublishPermissionService.evaluate(input);
    expect(result).toMatchObject({
      canPublish: false,
      reason: "PROFILE_NOT_BUSINESS",
      retryable: false,
    });
  });

  it("falha ao ler admin não vira negativa definitiva que admin contornaria", async () => {
    isAdmin.mockRejectedValue(new Error("role-rpc fora"));
    getAccessibleProfileById.mockResolvedValue({
      profile_type: "personal",
      user_id: "user-1",
    });
    const result = await VagasPublishPermissionService.evaluate(input);
    expect(result).toMatchObject({
      canPublish: false,
      reason: "UNKNOWN",
      retryable: true,
    });
  });

  it("falha ao ler admin não bloqueia quem já prova permissão pela empresa", async () => {
    isAdmin.mockRejectedValue(new Error("role-rpc fora"));
    const result = await VagasPublishPermissionService.evaluate(input);
    expect(result).toMatchObject({ canPublish: true, retryable: false });
  });
});
