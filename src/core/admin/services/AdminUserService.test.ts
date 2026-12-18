import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, resolveErrorMessage } = vi.hoisted(() => ({
  invoke: vi.fn(),
  resolveErrorMessage: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    functions: { invoke },
  },
  resolveSupabaseFunctionErrorMessage: resolveErrorMessage,
}));

vi.mock("./AdminRolesService", () => ({
  adminRolesService: {
    grantRole: vi.fn(),
    revokeRole: vi.fn(),
  },
}));

vi.mock("@/core/verification", () => ({
  VerificationAdminService: {
    verifyProfile: vi.fn(),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    error: vi.fn(),
  },
}));

import { AdminUserService } from "./AdminUserService";


const PROFILE_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "11111111-1111-4111-8111-111111111111";

function validUser(overrides: Record<string, unknown> = {}) {
  const profile = {
    id: PROFILE_ID,
    profile_type: "personal",
    name: "Usuaria Teste",
    username: "teste",
    avatar_url: null,
    public_neighborhood: null,
    public_city: null,
    verified: false,
    is_active: true,
    is_suspended: false,
    suspended_until: null,
    suspension_reason: null,
    reputation: 5,
    created_at: "2026-01-01T00:00:00.000Z",
  };
  return {
    user_id: USER_ID,
    email: "teste@example.com",
    phone: "",
    created_at: "2026-01-01T00:00:00.000Z",
    last_sign_in_at: null,
    email_confirmed: true,
    primary_profile: profile,
    profiles: [profile],
    roles: [],
    ...overrides,
  };
}

describe("AdminUserService Edge contracts", () => {
  beforeEach(() => {
    invoke.mockReset();
    resolveErrorMessage.mockReset();
    resolveErrorMessage.mockResolvedValue(null);
  });

  it("returns a validated paginated user list", async () => {
    invoke.mockResolvedValue({
      data: { users: [], total: 0, page: 0, pageSize: 50 },
      error: null,
    });

    await expect(AdminUserService.listUsers()).resolves.toEqual({
      users: [],
      total: 0,
      page: 0,
      pageSize: 50,
    });
  });

  it("rejects malformed pagination instead of accepting a partial admin response", async () => {
    invoke.mockResolvedValue({
      data: { users: [], total: 0, page: 0 },
      error: null,
    });

    await expect(AdminUserService.listUsers()).rejects.toThrow(
      "Invalid admin user list response",
    );
  });

  it("preserves a structured list error from the Edge function", async () => {
    const httpError = { message: "Edge Function returned a non-2xx status code" };
    invoke.mockResolvedValue({ data: null, error: httpError });
    resolveErrorMessage.mockResolvedValue("Forbidden: Admin access required");

    await expect(AdminUserService.listUsers()).rejects.toThrow(
      "Forbidden: Admin access required",
    );
    expect(resolveErrorMessage).toHaveBeenCalledWith(httpError);
  });

  it("rejects an invalid detail payload instead of reporting the user as absent", async () => {
    invoke.mockResolvedValue({ data: {}, error: null });

    await expect(
      AdminUserService.getUserById("11111111-1111-4111-8111-111111111111"),
    ).rejects.toThrow("Invalid admin user response");
  });

  it("returns null only for the Edge explicit not-found contract", async () => {
    const httpError = { message: "Edge Function returned a non-2xx status code" };
    invoke.mockResolvedValue({ data: null, error: httpError });

    resolveErrorMessage.mockResolvedValue("User not found");
    await expect(
      AdminUserService.getUserById("11111111-1111-4111-8111-111111111111"),
    ).resolves.toBeNull();

    resolveErrorMessage.mockResolvedValue("Profile not found for user");
    await expect(
      AdminUserService.getUserById("11111111-1111-4111-8111-111111111111"),
    ).resolves.toBeNull();
  });

  it("rejects a detail payload for a different user than commanded", async () => {
    invoke.mockResolvedValue({
      data: { user: validUser({ user_id: "99999999-9999-4999-8999-999999999999" }) },
      error: null,
    });

    await expect(AdminUserService.getUserById(USER_ID)).rejects.toThrow(
      "Invalid admin user response",
    );
  });

  it("returns the validated detail for the commanded user", async () => {
    invoke.mockResolvedValue({ data: { user: validUser() }, error: null });

    await expect(AdminUserService.getUserById(USER_ID)).resolves.toMatchObject({
      user_id: USER_ID,
    });
  });

  it("rejects a list page that does not echo the commanded pagination", async () => {
    invoke.mockResolvedValue({
      data: { users: [], total: 0, page: 1, pageSize: 50 },
      error: null,
    });

    await expect(AdminUserService.listUsers(0, 50)).rejects.toThrow(
      "Invalid admin user list response",
    );
  });

  it("rejects duplicated users and non-boolean suspension state in the list", async () => {
    invoke.mockResolvedValue({
      data: { users: [validUser(), validUser()], total: 2, page: 0, pageSize: 50 },
      error: null,
    });
    await expect(AdminUserService.listUsers()).rejects.toThrow(
      "Invalid admin user list response",
    );

    const broken = validUser();
    (broken.primary_profile as Record<string, unknown>).is_suspended = "false";
    invoke.mockResolvedValue({
      data: { users: [broken], total: 1, page: 0, pageSize: 50 },
      error: null,
    });
    await expect(AdminUserService.listUsers()).rejects.toThrow(
      "Invalid admin user list response",
    );
  });

  it("rejects suspension acks that do not prove target, state and affected count", async () => {
    const acks = [
      { success: true },
      { success: true, data: { target_kind: "profile", target_id: "99999999-9999-4999-8999-999999999999", suspended: true, affected_count: 1, profile_ids: ["99999999-9999-4999-8999-999999999999"] } },
      { success: true, data: { target_kind: "profile", target_id: PROFILE_ID, suspended: false, affected_count: 1, profile_ids: [PROFILE_ID] } },
      { success: true, data: { target_kind: "profile", target_id: PROFILE_ID, suspended: true, affected_count: 0, profile_ids: [] } },
    ];
    for (const ack of acks) {
      invoke.mockResolvedValue({ data: ack, error: null });
      await expect(
        AdminUserService.suspendProfile(PROFILE_ID, "Violacao confirmada"),
      ).rejects.toThrow("Resposta de suspensão não confirma o alvo solicitado");
    }
  });

  it("rejects a detail permission failure instead of masking it as not found", async () => {
    const httpError = { message: "Edge Function returned a non-2xx status code" };
    invoke.mockResolvedValue({ data: null, error: httpError });
    resolveErrorMessage.mockResolvedValue("Forbidden: Admin access required");

    await expect(
      AdminUserService.getUserById("11111111-1111-4111-8111-111111111111"),
    ).rejects.toThrow("Forbidden: Admin access required");
  });

  it("requires an explicit success result from the suspension broker", async () => {
    invoke.mockResolvedValue({ data: {}, error: null });

    await expect(
      AdminUserService.suspendProfile(
        "11111111-1111-4111-8111-111111111111",
        "Violacao confirmada de politica",
      ),
    ).rejects.toThrow("Falha ao atualizar suspensão");
  });

  it("preserves a structured suspension rejection", async () => {
    const httpError = { message: "Edge Function returned a non-2xx status code" };
    invoke.mockResolvedValue({ data: null, error: httpError });
    resolveErrorMessage.mockResolvedValue("Moderation target not found");

    await expect(
      AdminUserService.unsuspendUser(
        "22222222-2222-4222-8222-222222222222",
      ),
    ).rejects.toThrow("Moderation target not found");
  });

  it("accepts the canonical suspension success envelope", async () => {
    invoke.mockResolvedValue({
      data: {
        success: true,
        data: {
          target_kind: "profile",
          target_id: "11111111-1111-4111-8111-111111111111",
          suspended: true,
          affected_count: 1,
          profile_ids: ["11111111-1111-4111-8111-111111111111"],
        },
      },
      error: null,
    });

    await expect(
      AdminUserService.suspendProfile(
        "11111111-1111-4111-8111-111111111111",
        "Violacao confirmada de politica",
      ),
    ).resolves.toBeUndefined();
  });

  // Onda 290A: success:true sem prova do alvo/estado nao e sucesso.
  it.each([
    ["ack sem data", { success: true }],
    [
      "ack de outro alvo",
      {
        success: true,
        data: {
          target_kind: "profile",
          target_id: "99999999-9999-4999-8999-999999999999",
          suspended: true,
          affected_count: 1,
          profile_ids: ["99999999-9999-4999-8999-999999999999"],
        },
      },
    ],
    [
      "ack com estado oposto",
      {
        success: true,
        data: {
          target_kind: "profile",
          target_id: "11111111-1111-4111-8111-111111111111",
          suspended: false,
          affected_count: 1,
          profile_ids: ["11111111-1111-4111-8111-111111111111"],
        },
      },
    ],
    [
      "ack com zero afetados",
      {
        success: true,
        data: {
          target_kind: "profile",
          target_id: "11111111-1111-4111-8111-111111111111",
          suspended: true,
          affected_count: 0,
          profile_ids: [],
        },
      },
    ],
    [
      "ack com contagem divergente dos perfis",
      {
        success: true,
        data: {
          target_kind: "profile",
          target_id: "11111111-1111-4111-8111-111111111111",
          suspended: true,
          affected_count: 2,
          profile_ids: ["11111111-1111-4111-8111-111111111111"],
        },
      },
    ],
    [
      "ack de perfil sem o perfil alvo entre os afetados",
      {
        success: true,
        data: {
          target_kind: "profile",
          target_id: "11111111-1111-4111-8111-111111111111",
          suspended: true,
          affected_count: 1,
          profile_ids: ["99999999-9999-4999-8999-999999999999"],
        },
      },
    ],
  ])("rejects suspension false success: %s (onda 290A)", async (_label, data) => {
    invoke.mockResolvedValue({ data, error: null });

    await expect(
      AdminUserService.suspendProfile(
        "11111111-1111-4111-8111-111111111111",
        "Violacao confirmada de politica",
      ),
    ).rejects.toThrow(
      "Resposta de suspensão não confirma o alvo solicitado",
    );
  });

  it("accepts a user-level unsuspend ack covering every affected profile (onda 290A)", async () => {
    invoke.mockResolvedValue({
      data: {
        success: true,
        data: {
          target_kind: "user",
          target_id: "22222222-2222-4222-8222-222222222222",
          suspended: false,
          affected_count: 2,
          profile_ids: [
            "11111111-1111-4111-8111-111111111111",
            "33333333-3333-4333-8333-333333333333",
          ],
        },
      },
      error: null,
    });

    await expect(
      AdminUserService.unsuspendUser(
        "22222222-2222-4222-8222-222222222222",
      ),
    ).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledWith("admin-suspend-profile", {
      body: {
        action: "unsuspend",
        target_kind: "user",
        target_id: "22222222-2222-4222-8222-222222222222",
        reason: null,
        suspended_until: null,
      },
    });
  });
});
