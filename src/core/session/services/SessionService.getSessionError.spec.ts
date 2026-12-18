import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(() => ({
    data: { subscription: { unsubscribe: vi.fn() } },
  })),
  getActiveProfile: vi.fn(),
  switchActiveProfile: vi.fn(),
  getProfilesByUserId: vi.fn(),
}));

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
    switchActiveProfile: mocks.switchActiveProfile,
  },
}));

vi.mock("@/core/profiles/services/SessionProfileReader", () => ({
  SessionProfileReader: {
    getProfilesByUserId: mocks.getProfilesByUserId,
  },
}));

import { ACTIVE_PROFILE_STORAGE_KEY } from "@/core/profiles/constants/activeProfileStorage";
import { SessionService } from "./SessionService";
import { SessionState } from "../state/SessionState";

const staleUser = {
  id: "user-123",
  email: "test@example.com",
  emailConfirmed: true,
  createdAt: "2025-01-01T00:00:00.000Z",
};

function publishStaleProjection() {
  SessionState.setState({
    user: staleUser,
    activeProfile: null,
    profiles: [],
  });
  window.localStorage.setItem(ACTIVE_PROFILE_STORAGE_KEY, "profile-1");
}

describe("SessionService getSession authority (onda 284A)", () => {
  beforeEach(() => {
    SessionService.cleanup();
    SessionState.clear();
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it("propaga erro de refresh da sessão em vez de virar 'sem sessão' com sucesso falso", async () => {
    publishStaleProjection();
    const refreshError = new Error("refresh token request failed");
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: refreshError,
    });

    await expect(SessionService.refreshSession()).rejects.toBe(refreshError);

    // Erro transitório não é logout: a projeção conhecida é preservada como
    // estado degradado, mas a operação falha fechada e nenhum perfil é lido.
    expect(SessionState.getState().user?.id).toBe("user-123");
    expect(mocks.getProfilesByUserId).not.toHaveBeenCalled();
  });

  it("switchProfile recebe o erro real da autoridade, não 'Not authenticated'", async () => {
    const refreshError = new Error("refresh token request failed");
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: refreshError,
    });

    await expect(SessionService.switchProfile("profile-2")).rejects.toBe(
      refreshError,
    );
    expect(mocks.switchActiveProfile).not.toHaveBeenCalled();
  });

  it("autoridade sem sessão limpa projeção obsoleta em vez de manter usuário fantasma", async () => {
    publishStaleProjection();
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    await expect(SessionService.refreshSession()).resolves.toBeUndefined();

    expect(SessionState.getState().user).toBeNull();
    expect(SessionState.getState().activeProfile).toBeNull();
    expect(SessionState.getState().profiles).toEqual([]);
    expect(
      window.localStorage.getItem(ACTIVE_PROFILE_STORAGE_KEY),
    ).toBeNull();
    expect(mocks.getProfilesByUserId).not.toHaveBeenCalled();
  });
});
