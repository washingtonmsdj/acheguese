import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  let authListener: ((event: string, session: unknown) => void) | null = null;
  return {
    onAuthStateChange: vi.fn(
      (listener: (event: string, session: unknown) => void) => {
        authListener = listener;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    ),
    getAuthListener: () => authListener,
    resetAuthListener: () => {
      authListener = null;
    },
    getSession: vi.fn(),
    getActiveProfile: vi.fn(),
    getProfilesByUserId: vi.fn(),
  };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
    },
  },
}));

vi.mock("./SessionRpcService", () => ({
  SessionRpcService: {
    getActiveProfile: mocks.getActiveProfile,
    switchActiveProfile: vi.fn(),
  },
}));

vi.mock("@/core/profiles/services/SessionProfileReader", () => ({
  SessionProfileReader: {
    getProfilesByUserId: mocks.getProfilesByUserId,
  },
}));

import { SessionService } from "./SessionService";
import { SessionState } from "../state/SessionState";

function makeSession(accessToken: string) {
  return {
    access_token: accessToken,
    user: {
      id: "user-123",
      email: "test@example.com",
      email_confirmed_at: "2026-01-01T00:00:00.000Z",
      created_at: "2025-01-01T00:00:00.000Z",
    },
  };
}

const profileRow = {
  id: "profile-1",
  user_id: "user-123",
  name: "Pessoa",
  display_name: "Pessoa",
  username: "pessoa",
  avatar_url: null,
  bio: null,
  profile_type: "personal",
  city: "Salvador",
  neighborhood: "Barra",
  state: "BA",
  street: null,
  telefone: null,
  whatsapp: null,
  location_id: null,
  is_active: true,
  verified: false,
  created_at: "2026-01-01T00:00:00.000Z",
};

describe("SessionService init superseded by a newer auth event (onda 301A)", () => {
  beforeEach(() => {
    SessionService.cleanup();
    SessionState.clear();
    mocks.resetAuthListener();
    vi.clearAllMocks();
    mocks.getActiveProfile.mockResolvedValue(profileRow);
    mocks.getProfilesByUserId.mockResolvedValue([profileRow]);
  });

  it("resolves initializeSession when TOKEN_REFRESHED supersedes INITIAL_SESSION before its load runs", async () => {
    SessionService.initialize();
    const authListener = mocks.getAuthListener();
    const initialization = SessionService.initializeSession();

    authListener?.("INITIAL_SESSION", makeSession("token-1"));
    // Refresh lands before the queued INITIAL_SESSION load executes: the
    // initial load is discarded as stale, so the newer load must settle init.
    authListener?.("TOKEN_REFRESHED", makeSession("token-2"));

    await expect(initialization).resolves.toBeUndefined();
    expect(SessionState.getState().user?.id).toBe("user-123");
    expect(SessionState.getState().activeProfile?.id).toBe("profile-1");
  });

  it("rejects initializeSession when the superseding load fails (erro ≠ vazio)", async () => {
    mocks.getProfilesByUserId.mockRejectedValue(
      new Error("profile broker unavailable"),
    );

    SessionService.initialize();
    const authListener = mocks.getAuthListener();
    const initialization = SessionService.initializeSession();

    authListener?.("INITIAL_SESSION", makeSession("token-1"));
    authListener?.("TOKEN_REFRESHED", makeSession("token-2"));

    await expect(initialization).rejects.toThrow("profile broker unavailable");
    expect(SessionState.getState().user?.id).toBe("user-123");
  });
});
