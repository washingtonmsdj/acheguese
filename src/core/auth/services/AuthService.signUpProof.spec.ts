import { beforeEach, describe, expect, it, vi } from "vitest";

import { TERMS_OF_SERVICE_VERSION } from "@/core/legal/termsOfService";

const mocks = vi.hoisted(() => ({
  signUp: vi.fn(),
  refreshSession: vi.fn(),
  checkPasswordCompromise: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { auth: { signUp: mocks.signUp } },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { refreshSession: mocks.refreshSession },
}));

vi.mock("@/core/auth/utils/compromisedPassword", () => ({
  checkPasswordCompromise: mocks.checkPasswordCompromise,
}));

import { AuthService } from "./AuthService";

/**
 * Onda 293A — cadastro sem sucesso falso.
 *
 * Erro ausente do provedor não prova conta criada: sem usuário, a UI
 * navegava para "confirme seu e-mail" (sessão nula) ou para o primeiro
 * acesso (sessão presente) aguardando uma conta/sessão inexistente.
 * A prova é o usuário retornado — e, havendo sessão, ela precisa ser
 * do mesmo usuário.
 */
describe("AuthService.signUp proof (onda 293A)", () => {
  const input = {
    email: "ana@example.com",
    password: "SenhaSegura@2026",
    name: "Ana Souza",
    termsAcceptance: {
      accepted: true as const,
      version: TERMS_OF_SERVICE_VERSION,
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.refreshSession.mockResolvedValue(undefined);
    mocks.checkPasswordCompromise.mockResolvedValue({
      blocked: false,
      count: 0,
      unavailable: false,
    });
  });

  it("rejects a sessionless signup without a user instead of claiming email confirmation", async () => {
    mocks.signUp.mockResolvedValue({
      data: { user: null, session: null },
      error: null,
    });

    await expect(AuthService.signUp(input)).rejects.toMatchObject({
      code: "SIGNUP_USER_MISSING",
      status: 502,
    });
    expect(mocks.refreshSession).not.toHaveBeenCalled();
  });

  it("rejects a signup session that does not belong to the returned user", async () => {
    mocks.signUp.mockResolvedValue({
      data: {
        user: { id: "user-1" },
        session: { access_token: "token", user: { id: "user-2" } },
      },
      error: null,
    });

    await expect(AuthService.signUp(input)).rejects.toMatchObject({
      code: "SIGNUP_USER_MISSING",
      status: 502,
    });
    expect(mocks.refreshSession).not.toHaveBeenCalled();
  });

  it("accepts a sessionless signup with a user as pending email confirmation", async () => {
    mocks.signUp.mockResolvedValue({
      data: { user: { id: "user-1" }, session: null },
      error: null,
    });

    await expect(AuthService.signUp(input)).resolves.toEqual({
      requiresEmailConfirmation: true,
    });
  });

  it("accepts an immediate session owned by the returned user", async () => {
    mocks.signUp.mockResolvedValue({
      data: {
        user: { id: "user-1" },
        session: { access_token: "token", user: { id: "user-1" } },
      },
      error: null,
    });

    await expect(AuthService.signUp(input)).resolves.toEqual({
      requiresEmailConfirmation: false,
    });
    expect(mocks.refreshSession).toHaveBeenCalledTimes(1);
  });
});
