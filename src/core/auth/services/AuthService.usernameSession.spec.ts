import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  setSession: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    auth: {
      setSession: mocks.setSession,
    },
  },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {},
}));

vi.mock("@/core/session/services/SessionSignOutRecovery", () => ({
  recoverForcedLocalSignOut: vi.fn(),
}));

vi.mock("@/core/auth/utils/compromisedPassword", () => ({
  checkPasswordCompromise: vi.fn(),
}));

vi.mock("@/shared/config/publicSupabase", () => ({
  PUBLIC_SUPABASE_CONFIG: {
    url: "https://username-session-contract.invalid",
    publishableKey: "username-session-contract-key",
  },
  buildSupabaseFunctionUrl: (name: string) =>
    `https://username-session-contract.invalid/functions/v1/${name}`,
}));

import { AuthService } from "./AuthService";
import {
  getAuthErrorMessage,
  isAuthServiceUnavailableError,
} from "../utils/authMessages";

/**
 * Onda 295A — login por @usuário sem sucesso falso.
 *
 * A 286 provou sessão no login por e-mail/Google e a 293 no cadastro; o
 * login por username ficou fora: `setSession` sem erro mas sem
 * usuário/sessão resolvia como sucesso e a LoginPage (que só navega quando
 * a sessão é publicada) ficava em estado busy para sempre. Payload do
 * broker com tokens não-string ou resposta 5xx sem corpo também viravam
 * "credenciais incorretas", culpando a senha por falha do provedor.
 */
describe("AuthService.signInWithUsername session authority (onda 295A)", () => {
  const credentials = { username: "ana", password: "SenhaForte123!" };

  function brokerResponse(status: number, body: unknown) {
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () =>
        typeof body === "string" ? body : JSON.stringify(body),
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", mocks.fetch);
    mocks.fetch.mockResolvedValue(
      brokerResponse(200, {
        session: { access_token: "access", refresh_token: "refresh" },
      }),
    );
    mocks.setSession.mockResolvedValue({
      data: {
        user: { id: "user-1" },
        session: { access_token: "access", refresh_token: "refresh" },
      },
      error: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("accepts username login only with a published user and session", async () => {
    await expect(
      AuthService.signInWithUsername(credentials),
    ).resolves.toBeUndefined();
    expect(mocks.setSession).toHaveBeenCalledWith({
      access_token: "access",
      refresh_token: "refresh",
    });
  });

  it("rejects when setSession returns no session despite no error", async () => {
    mocks.setSession.mockResolvedValue({
      data: { user: { id: "user-1" }, session: null },
      error: null,
    });

    const failure = await AuthService.signInWithUsername(credentials).catch(
      (error: unknown) => error,
    );

    expect(failure).toMatchObject({
      code: "LOGIN_SESSION_MISSING",
      status: 502,
    });
    expect(isAuthServiceUnavailableError(failure)).toBe(true);
    expect(getAuthErrorMessage(failure)).not.toMatch(/incorretos/i);
  });

  it("rejects when setSession returns a session without a user", async () => {
    mocks.setSession.mockResolvedValue({
      data: {
        user: null,
        session: { access_token: "access", refresh_token: "refresh" },
      },
      error: null,
    });

    await expect(
      AuthService.signInWithUsername(credentials),
    ).rejects.toMatchObject({ code: "LOGIN_SESSION_MISSING", status: 502 });
  });

  it("rejects non-string broker tokens before calling setSession", async () => {
    mocks.fetch.mockResolvedValue(
      brokerResponse(200, {
        session: { access_token: 123, refresh_token: { token: "refresh" } },
      }),
    );

    await expect(
      AuthService.signInWithUsername(credentials),
    ).rejects.toMatchObject({ code: "LOGIN_SESSION_MISSING", status: 502 });
    expect(mocks.setSession).not.toHaveBeenCalled();
  });

  it("does not blame credentials for a broker 5xx without an error body", async () => {
    mocks.fetch.mockResolvedValue(brokerResponse(502, "<html>bad gateway"));

    const failure = await AuthService.signInWithUsername(credentials).catch(
      (error: unknown) => error,
    );

    expect(failure).toMatchObject({ status: 502 });
    expect(isAuthServiceUnavailableError(failure)).toBe(true);
    expect(getAuthErrorMessage(failure)).not.toMatch(/incorretos/i);
    expect(mocks.setSession).not.toHaveBeenCalled();
  });

  it("preserves the broker credential error on a 401", async () => {
    mocks.fetch.mockResolvedValue(
      brokerResponse(401, { error: "Invalid login credentials" }),
    );

    const failure = await AuthService.signInWithUsername(credentials).catch(
      (error: unknown) => error,
    );

    expect(getAuthErrorMessage(failure)).toMatch(/incorretos/i);
    expect(isAuthServiceUnavailableError(failure)).toBe(false);
  });
});
