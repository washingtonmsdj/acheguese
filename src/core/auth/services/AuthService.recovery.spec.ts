import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  supabaseSignOut: vi.fn(),
  isCurrentSessionRecovery: vi.fn(),
  checkPasswordCompromise: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    auth: {
      updateUser: mocks.updateUser,
      signOut: mocks.supabaseSignOut,
    },
  },
}));

vi.mock("@/core/auth/services/AuthRecoveryAuthority", () => ({
  AuthRecoveryAuthority: {
    isCurrentSessionRecovery: mocks.isCurrentSessionRecovery,
  },
}));

vi.mock("@/core/auth/utils/compromisedPassword", () => ({
  checkPasswordCompromise: mocks.checkPasswordCompromise,
}));

vi.mock("@/shared/config/publicSupabase", () => ({
  PUBLIC_SUPABASE_CONFIG: {
    url: "https://recovery-contract.invalid",
    publishableKey: "recovery-contract-key",
  },
  buildSupabaseFunctionUrl: (name: string) =>
    `https://recovery-contract.invalid/functions/v1/${name}`,
}));

import { SessionState } from "@/core/session/state/SessionState";
import { AuthService } from "./AuthService";

describe("AuthService recovery password authority", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    SessionState.setState({
      user: {
        id: "user-a",
        email: "user-a@example.com",
        emailConfirmed: true,
        createdAt: "2026-12-18T00:00:00.000Z",
      },
    });
    mocks.checkPasswordCompromise.mockResolvedValue({
      blocked: false,
      count: 0,
      unavailable: false,
    });
    mocks.supabaseSignOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    SessionState.clear();
    vi.restoreAllMocks();
  });

  it("fails closed before password mutation when the verified session is not recovery", async () => {
    mocks.isCurrentSessionRecovery.mockResolvedValue(false);
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockResolvedValue(undefined);
    const signOutOtherSessions = vi
      .spyOn(AuthService, "signOutOtherSessions")
      .mockResolvedValue(undefined);

    await expect(
      AuthService.updateRecoveredPassword("NovaSenha@2026"),
    ).rejects.toMatchObject({
      code: "RECOVERY_SESSION_REQUIRED",
      status: 401,
    });

    expect(mocks.checkPasswordCompromise).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(signOutOtherSessions).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("blocks a compromised recovered password after recovery authority and before mutation", async () => {
    mocks.isCurrentSessionRecovery.mockResolvedValue(true);
    mocks.checkPasswordCompromise.mockResolvedValue({
      blocked: true,
      count: 91,
      unavailable: false,
      message: "Senha encontrada em vazamentos.",
    });
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockResolvedValue(undefined);

    await expect(
      AuthService.updateRecoveredPassword("SenhaVazada@2026"),
    ).rejects.toMatchObject({
      code: "PASSWORD_COMPROMISED",
      status: 400,
      message: "Senha encontrada em vazamentos.",
    });

    expect(mocks.isCurrentSessionRecovery).toHaveBeenCalledTimes(1);
    expect(mocks.checkPasswordCompromise).toHaveBeenCalledWith(
      "SenhaVazada@2026",
    );
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("mutates, revokes other sessions, then disposes the temporary session only after verified recovery authority", async () => {
    mocks.isCurrentSessionRecovery.mockResolvedValue(true);
    mocks.updateUser.mockResolvedValue({ error: null });
    const signOutOtherSessions = vi
      .spyOn(AuthService, "signOutOtherSessions")
      .mockResolvedValue(undefined);
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockResolvedValue(undefined);

    await expect(
      AuthService.updateRecoveredPassword("NovaSenha@2026"),
    ).resolves.toBeUndefined();

    expect(mocks.checkPasswordCompromise).toHaveBeenCalledWith("NovaSenha@2026");
    expect(mocks.updateUser).toHaveBeenCalledWith({
      password: "NovaSenha@2026",
    });
    expect(signOutOtherSessions).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledTimes(1);
    // Revocation needs the still-valid recovery session: others before local.
    expect(signOutOtherSessions.mock.invocationCallOrder[0]).toBeLessThan(
      signOut.mock.invocationCallOrder[0],
    );
  });

  it("reports partial success and still disposes locally when revoking other sessions fails", async () => {
    mocks.isCurrentSessionRecovery.mockResolvedValue(true);
    mocks.updateUser.mockResolvedValue({ error: null });
    const signOutOtherSessions = vi
      .spyOn(AuthService, "signOutOtherSessions")
      .mockRejectedValue(new Error("revoke failed"));
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockResolvedValue(undefined);

    await expect(
      AuthService.updateRecoveredPassword("NovaSenha@2026"),
    ).rejects.toMatchObject({
      code: "PASSWORD_CHANGED_SESSION_REVOKE_FAILED",
      status: 500,
    });

    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(signOutOtherSessions).toHaveBeenCalledTimes(1);
    // Temporary session must not stay alive even when revocation failed.
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("reports revoke partial success when both revocation and local disposal fail", async () => {
    mocks.isCurrentSessionRecovery.mockResolvedValue(true);
    mocks.updateUser.mockResolvedValue({ error: null });
    vi.spyOn(AuthService, "signOutOtherSessions").mockRejectedValue(
      new Error("revoke failed"),
    );
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockRejectedValue(new Error("local cleanup failed"));

    await expect(
      AuthService.updateRecoveredPassword("NovaSenha@2026"),
    ).rejects.toMatchObject({
      code: "PASSWORD_CHANGED_SESSION_REVOKE_FAILED",
      status: 500,
    });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("reports partial success when password changed but temporary session disposal fails", async () => {
    mocks.isCurrentSessionRecovery.mockResolvedValue(true);
    mocks.updateUser.mockResolvedValue({ error: null });
    const signOutOtherSessions = vi
      .spyOn(AuthService, "signOutOtherSessions")
      .mockResolvedValue(undefined);
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockRejectedValue(new Error("local cleanup failed"));

    await expect(
      AuthService.updateRecoveredPassword("NovaSenha@2026"),
    ).rejects.toMatchObject({
      code: "RECOVERY_SESSION_DISPOSAL_FAILED",
      status: 500,
    });

    expect(signOutOtherSessions).toHaveBeenCalledTimes(1);
    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(mocks.updateUser).toHaveBeenCalledWith({
      password: "NovaSenha@2026",
    });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("does not sign out or fake success when the recovery mutation fails", async () => {
    mocks.isCurrentSessionRecovery.mockResolvedValue(true);
    mocks.updateUser.mockResolvedValue({
      error: new Error("recovery mutation failed"),
    });
    const signOutOtherSessions = vi
      .spyOn(AuthService, "signOutOtherSessions")
      .mockResolvedValue(undefined);
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockResolvedValue(undefined);

    await expect(
      AuthService.updateRecoveredPassword("NovaSenha@2026"),
    ).rejects.toThrow("recovery mutation failed");

    expect(signOutOtherSessions).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("checks leaked-password authority before an ordinary account password mutation", async () => {
    mocks.updateUser.mockResolvedValue({
      data: { user: { id: "user-a" } },
      error: null,
    });
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockResolvedValue(undefined);

    await expect(
      AuthService.updatePassword("NovaSenha@2026", "123456"),
    ).resolves.toBeUndefined();

    expect(mocks.checkPasswordCompromise).toHaveBeenCalledTimes(1);
    expect(mocks.checkPasswordCompromise).toHaveBeenCalledWith("NovaSenha@2026");
    expect(mocks.isCurrentSessionRecovery).not.toHaveBeenCalled();
    expect(mocks.updateUser).toHaveBeenCalledWith({
      password: "NovaSenha@2026",
      nonce: "123456",
    });
    expect(mocks.supabaseSignOut).toHaveBeenCalledWith({ scope: "others" });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("blocks a compromised account password before Supabase mutation", async () => {
    mocks.checkPasswordCompromise.mockResolvedValue({
      blocked: true,
      count: 42,
      unavailable: false,
      message: "Senha encontrada em vazamentos.",
    });

    await expect(
      AuthService.updatePassword("SenhaVazada@2026"),
    ).rejects.toMatchObject({
      code: "PASSWORD_COMPROMISED",
      status: 400,
      message: "Senha encontrada em vazamentos.",
    });

    expect(mocks.checkPasswordCompromise).toHaveBeenCalledWith(
      "SenhaVazada@2026",
    );
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.supabaseSignOut).not.toHaveBeenCalled();
  });

  it("reports honest partial success when an account password change cannot revoke other sessions", async () => {
    mocks.updateUser.mockResolvedValue({
      data: { user: { id: "user-a" } },
      error: null,
    });
    mocks.supabaseSignOut.mockResolvedValue({
      error: new Error("revoke unavailable"),
    });

    await expect(
      AuthService.updatePassword("NovaSenha@2026"),
    ).rejects.toMatchObject({
      code: "PASSWORD_CHANGED_SESSION_REVOKE_FAILED",
      status: 500,
    });

    expect(mocks.updateUser).toHaveBeenCalledTimes(1);
    expect(mocks.supabaseSignOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("still disposes the recovery session and reports partial success when revoking other sessions fails", async () => {
    mocks.isCurrentSessionRecovery.mockResolvedValue(true);
    mocks.updateUser.mockResolvedValue({ error: null });
    mocks.supabaseSignOut.mockResolvedValue({
      error: new Error("revoke unavailable"),
    });
    const signOut = vi
      .spyOn(AuthService, "signOut")
      .mockResolvedValue(undefined);

    await expect(
      AuthService.updateRecoveredPassword("NovaSenha@2026"),
    ).rejects.toMatchObject({
      code: "PASSWORD_CHANGED_SESSION_REVOKE_FAILED",
      status: 500,
    });

    expect(mocks.supabaseSignOut).toHaveBeenCalledWith({ scope: "others" });
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
