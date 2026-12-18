import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signInWithOAuth: mocks.signInWithOAuth,
      updateUser: mocks.updateUser,
    },
  },
}));

vi.mock("@/shared/config/publicSupabase", () => ({
  PUBLIC_SUPABASE_CONFIG: {
    url: "https://login-session-contract.invalid",
    publishableKey: "login-session-contract-key",
  },
  buildSupabaseFunctionUrl: (name: string) =>
    `https://login-session-contract.invalid/functions/v1/${name}`,
}));

import { AuthService } from "./AuthService";
import { SessionState } from "@/core/session/state/SessionState";
import { getAuthErrorMessage, isAuthServiceUnavailableError } from "../utils/authMessages";

/**
 * Onda 286A — login sem sucesso falso.
 *
 * A LoginPage só destrava/navega quando a sessão é publicada; se o
 * AuthService resolvesse sem sessão (ou sem redirect do Google), a tela
 * ficaria em estado busy para sempre, sem erro. Erro ausente do provedor
 * não é prova de login: sessão/usuário (e URL de redirect) são.
 */
describe("AuthService login session authority (onda 286A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects email/password login when the provider returns no session", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: { id: "user-1" }, session: null },
      error: null,
    });

    const failure = await AuthService.signIn({
      email: "pessoa@exemplo.com",
      password: "SenhaForte123!",
    }).catch((error: unknown) => error);

    expect(failure).toMatchObject({ code: "LOGIN_SESSION_MISSING" });
    // Não é credencial incorreta: a UI não deve marcar o campo de senha.
    expect(isAuthServiceUnavailableError(failure)).toBe(true);
    expect(getAuthErrorMessage(failure)).not.toMatch(/incorretos/i);
  });

  it("rejects email/password login when the provider returns no user", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null, session: { access_token: "token" } },
      error: null,
    });

    await expect(
      AuthService.signIn({
        email: "pessoa@exemplo.com",
        password: "SenhaForte123!",
      }),
    ).rejects.toMatchObject({ code: "LOGIN_SESSION_MISSING" });
  });

  it("accepts email/password login only with user and session", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: {
        user: { id: "user-1" },
        session: { access_token: "token", refresh_token: "refresh" },
      },
      error: null,
    });

    await expect(
      AuthService.signIn({
        email: " Pessoa@Exemplo.com ",
        password: "SenhaForte123!",
      }),
    ).resolves.toBeUndefined();
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: "pessoa@exemplo.com",
      password: "SenhaForte123!",
    });
  });

  it("still propagates provider credential errors unchanged", async () => {
    const providerError = new Error("Invalid login credentials");
    mocks.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: providerError,
    });

    await expect(
      AuthService.signIn({
        email: "pessoa@exemplo.com",
        password: "errada",
      }),
    ).rejects.toBe(providerError);
  });

  it("rejects Google login when no redirect URL is issued", async () => {
    mocks.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: null },
      error: null,
    });

    const failure = await AuthService.signInWithGoogle().catch(
      (error: unknown) => error,
    );

    expect(failure).toMatchObject({ code: "LOGIN_REDIRECT_MISSING" });
    expect(isAuthServiceUnavailableError(failure)).toBe(true);
  });

  it("accepts Google login when the redirect URL is issued", async () => {
    mocks.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com/o/oauth2" },
      error: null,
    });

    await expect(AuthService.signInWithGoogle()).resolves.toBeUndefined();
  });

  it("normalizes the new email at the canonical boundary before updateUser", async () => {
    SessionState.setState({
      user: {
        id: "user-1",
        email: "user-1@example.com",
        emailConfirmed: true,
        createdAt: "2026-12-18T00:00:00.000Z",
      },
    });
    mocks.updateUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });

    await AuthService.updateEmail(" Novo@Exemplo.COM ");

    expect(mocks.updateUser).toHaveBeenCalledWith(
      { email: "novo@exemplo.com" },
      expect.objectContaining({ emailRedirectTo: expect.any(String) }),
    );
  });
});
