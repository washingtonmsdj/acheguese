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
