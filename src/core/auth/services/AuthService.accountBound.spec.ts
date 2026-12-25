import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateUser: vi.fn(),
  signOut: vi.fn(),
  reauthenticate: vi.fn(),
  checkPasswordCompromise: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    auth: {
      updateUser: mocks.updateUser,
      signOut: mocks.signOut,
      reauthenticate: mocks.reauthenticate,
    },
  },
}));

vi.mock("@/core/auth/utils/compromisedPassword", () => ({
  checkPasswordCompromise: mocks.checkPasswordCompromise,
}));

vi.mock("@/shared/config/publicSupabase", () => ({
  PUBLIC_SUPABASE_CONFIG: {
    url: "https://account-bound.invalid",
    publishableKey: "account-bound-key",
  },
  buildSupabaseFunctionUrl: (name: string) =>
    `https://account-bound.invalid/functions/v1/${name}`,
}));

import { SessionState } from "@/core/session/state/SessionState";
import type { User } from "@/core/session/types";
import { AuthService } from "./AuthService";

function sessionUser(id: string): User {
  return {
    id,
    email: `${id}@example.com`,
    emailConfirmed: true,
    createdAt: "2026-12-18T00:00:00.000Z",
  };
}

describe("AuthService account-bound credential mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    SessionState.clear();
    mocks.checkPasswordCompromise.mockResolvedValue({
      blocked: false,
      count: 0,
      unavailable: false,
    });
  });

  afterEach(() => {
    SessionState.clear();
  });

  it("does not change the password of the account that replaced the session during the HIBP check", async () => {
    SessionState.setState({ user: sessionUser("user-a") });
    mocks.checkPasswordCompromise.mockImplementation(async () => {
      // Account switch in another tab while the compromise check is in flight.
      SessionState.setState({ user: sessionUser("user-b") });
      return { blocked: false, count: 0, unavailable: false };
    });
    mocks.updateUser.mockResolvedValue({
      data: { user: { id: "user-b" } },
      error: null,
    });

    await expect(AuthService.updatePassword("NovaSenha@2026")).rejects.toMatchObject({
      code: "AUTH_ACCOUNT_CHANGED",
    });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("fails closed without a session instead of mutating credentials", async () => {
    await expect(AuthService.updatePassword("NovaSenha@2026")).rejects.toMatchObject({
      code: "AUTH_SESSION_REQUIRED",
    });
    await expect(AuthService.updateEmail("novo@example.com")).rejects.toMatchObject({
      code: "AUTH_SESSION_REQUIRED",
    });
    await expect(AuthService.requestPasswordReauthentication()).rejects.toMatchObject({
      code: "AUTH_SESSION_REQUIRED",
    });
    await expect(AuthService.signOutOtherSessions()).rejects.toMatchObject({
      code: "AUTH_SESSION_REQUIRED",
    });
    expect(mocks.checkPasswordCompromise).not.toHaveBeenCalled();
    expect(mocks.updateUser).not.toHaveBeenCalled();
    expect(mocks.reauthenticate).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("never reports password success without proof for the same account", async () => {
    SessionState.setState({ user: sessionUser("user-a") });
    mocks.updateUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(AuthService.updatePassword("NovaSenha@2026")).rejects.toMatchObject({
      code: "AUTH_MUTATION_UNPROVEN",
    });

    mocks.updateUser.mockResolvedValue({
      data: { user: { id: "user-b" } },
      error: null,
    });
    await expect(AuthService.updatePassword("NovaSenha@2026")).rejects.toMatchObject({
      code: "AUTH_MUTATION_UNPROVEN",
    });
  });

  it("never reports email-change success without proof for the same account and normalizes the address", async () => {
    SessionState.setState({ user: sessionUser("user-a") });
    mocks.updateUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(
      AuthService.updateEmail("  Novo@Example.COM  "),
    ).rejects.toMatchObject({ code: "AUTH_MUTATION_UNPROVEN" });
    expect(mocks.updateUser).toHaveBeenCalledWith(
      { email: "novo@example.com" },
      { emailRedirectTo: expect.any(String) },
    );

    mocks.updateUser.mockResolvedValue({
      data: { user: { id: "user-a" } },
      error: null,
    });
    await expect(AuthService.updateEmail("novo@example.com")).resolves.toBeUndefined();
  });

  it("does not report reauthentication or other-session revocation as success after an account switch", async () => {
    SessionState.setState({ user: sessionUser("user-a") });
    mocks.reauthenticate.mockImplementation(async () => {
      SessionState.setState({ user: sessionUser("user-b") });
      return { error: null };
    });

    await expect(AuthService.requestPasswordReauthentication()).rejects.toMatchObject({
      code: "AUTH_ACCOUNT_CHANGED",
    });

    SessionState.setState({ user: sessionUser("user-a") });
    mocks.signOut.mockImplementation(async () => {
      SessionState.clear();
      return { error: null };
    });

    await expect(AuthService.signOutOtherSessions()).rejects.toMatchObject({
      code: "AUTH_ACCOUNT_CHANGED",
    });
  });

  it("keeps the legitimate same-account flows working", async () => {
    SessionState.setState({ user: sessionUser("user-a") });
    mocks.updateUser.mockResolvedValue({
      data: { user: { id: "user-a" } },
      error: null,
    });
    mocks.reauthenticate.mockResolvedValue({ error: null });
    mocks.signOut.mockResolvedValue({ error: null });

    await expect(
      AuthService.updatePassword("NovaSenha@2026", "123456"),
    ).resolves.toBeUndefined();
    await expect(AuthService.requestPasswordReauthentication()).resolves.toBeUndefined();
    await expect(AuthService.signOutOtherSessions()).resolves.toBeUndefined();
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "others" });
  });
});
