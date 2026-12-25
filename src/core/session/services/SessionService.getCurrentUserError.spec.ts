import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(() => ({
    data: { subscription: { unsubscribe: vi.fn() } },
  })),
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

vi.mock("@/core/profiles/services/SessionProfileReader", () => ({
  SessionProfileReader: {
    getProfilesByUserId: mocks.getProfilesByUserId,
  },
}));

import { SessionService } from "./SessionService";
import { SessionState } from "../state/SessionState";

describe("SessionService.getCurrentUser erro ≠ deslogado (onda 285A)", () => {
  beforeEach(() => {
    SessionService.cleanup();
    SessionState.clear();
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it("propaga falha ao ler a sessão em vez de virar null (deslogado)", async () => {
    const failure = new Error("session storage unavailable");
    mocks.getSession.mockRejectedValue(failure);

    await expect(SessionService.getCurrentUser()).rejects.toBe(failure);
  });

  it("null somente quando a autoridade afirma que não há sessão", async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    await expect(SessionService.getCurrentUser()).resolves.toBeNull();
  });

  it("retorna o usuário mapeado quando há sessão", async () => {
    mocks.getSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: "user-123",
            email: "test@example.com",
            email_confirmed_at: "2026-01-01T00:00:00.000Z",
            created_at: "2025-01-01T00:00:00.000Z",
          },
        },
      },
      error: null,
    });

    await expect(SessionService.getCurrentUser()).resolves.toEqual({
      id: "user-123",
      email: "test@example.com",
      emailConfirmed: true,
      createdAt: "2025-01-01T00:00:00.000Z",
    });
  });
});
