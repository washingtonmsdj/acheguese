import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  removeItem: vi.fn(),
  getItem: vi.fn(),
  recoverForcedLocalSignOut: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { auth: { signOut: mocks.signOut } },
}));

vi.mock("@/integrations/supabase/cookieStorage", () => ({
  createBrowserAuthStorage: () => ({
    removeItem: mocks.removeItem,
    getItem: mocks.getItem,
  }),
}));

vi.mock("@/core/session/services/SessionSignOutRecovery", () => ({
  recoverForcedLocalSignOut: mocks.recoverForcedLocalSignOut,
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {
    getCurrentUser: vi.fn(),
    refreshSession: vi.fn(),
    onAuthStateChange: vi.fn(() => () => undefined),
  },
}));

vi.mock("@/core/auth/services/AuthRecoveryAuthority", () => ({
  AuthRecoveryAuthority: { isCurrentSessionRecovery: vi.fn() },
}));

vi.mock("@/core/auth/utils/compromisedPassword", () => ({
  checkPasswordCompromise: vi.fn(),
}));

vi.mock("@/shared/config/publicSupabase", () => ({
  PUBLIC_SUPABASE_CONFIG: {
    url: "https://signout-contract.invalid",
    publishableKey: "signout-contract-key",
  },
  buildSupabaseFunctionUrl: (name: string) =>
    `https://signout-contract.invalid/functions/v1/${name}`,
}));

import { AuthService } from "./AuthService";

describe("AuthService.signOut single-flight (onda 292A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signOut.mockResolvedValue({ error: null });
    mocks.removeItem.mockResolvedValue(undefined);
    mocks.getItem.mockResolvedValue(null);
  });

  it("concurrent callers share one sign-out instead of racing local cleanup", async () => {
    let release!: (value: { error: null }) => void;
    mocks.signOut.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    const first = AuthService.signOut();
    const second = AuthService.signOut();
    release({ error: null });

    await expect(Promise.all([first, second])).resolves.toEqual([
      undefined,
      undefined,
    ]);
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.recoverForcedLocalSignOut).toHaveBeenCalledTimes(1);
  });

  it("a failed local cleanup rejects every concurrent caller and a later retry runs again", async () => {
    // Cookie removal silently failed: the session is still readable, so
    // signOut must fail closed instead of reporting a false logout.
    mocks.getItem.mockResolvedValueOnce("stale-session");

    const first = AuthService.signOut();
    const second = AuthService.signOut();

    await expect(first).rejects.toThrow(
      "Não foi possível encerrar a sessão local com segurança.",
    );
    await expect(second).rejects.toThrow(
      "Não foi possível encerrar a sessão local com segurança.",
    );
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.recoverForcedLocalSignOut).not.toHaveBeenCalled();

    await expect(AuthService.signOut()).resolves.toBeUndefined();
    expect(mocks.signOut).toHaveBeenCalledTimes(2);
    expect(mocks.recoverForcedLocalSignOut).toHaveBeenCalledTimes(1);
  });

  it("does not cache a completed sign-out forever", async () => {
    await AuthService.signOut();
    await AuthService.signOut();

    expect(mocks.signOut).toHaveBeenCalledTimes(2);
    expect(mocks.recoverForcedLocalSignOut).toHaveBeenCalledTimes(2);
  });
});
