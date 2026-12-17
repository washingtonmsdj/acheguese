/**
 * AUTH SERVICE
 *
 * Fronteira canônica para operações de autenticação. Estado de sessão pertence
 * a core/session; autorização global pertence a core/authorization; identidade
 * pública pertence a core/public-identity/profiles.
 */

import {
  AUTH_PATHS,
  buildEmailChangeConfirmationPath,
  buildEmailConfirmationLoginPath,
  buildPasswordRecoveryPath,
} from "@/core/auth/constants/authFlow";
import { parseAuthIdentifier } from "@/core/auth/utils/authIdentifier";
import { checkPasswordCompromise } from "@/core/auth/utils/compromisedPassword";
import { isCurrentTermsAcceptance } from "@/core/legal/termsOfService";
import { recoverForcedLocalSignOut } from "@/core/session/services/SessionSignOutRecovery";
import { SessionService } from "@/core/session/services/SessionService";
import { supabase } from "@/integrations/supabase";
import { createBrowserAuthStorage } from "@/integrations/supabase/cookieStorage";
import { AUTH_STORAGE_KEY } from "@/shared/config/security.config";
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import {
  buildSupabaseFunctionUrl,
  PUBLIC_SUPABASE_CONFIG,
} from "@/shared/config/publicSupabase";
import { logger } from "@/shared/utils/logger";
import { AuthRecoveryAuthority } from "./AuthRecoveryAuthority";
import { AuthError } from "./types";

interface UsernameLoginResponse {
  session?: {
    access_token?: string;
    refresh_token?: string;
  };
  error?: string;
}

export const AUTH_USERNAME_LOGIN_TIMEOUT_MS = 30_000;
const SIGN_OUT_TIMEOUT_MS = 8_000;
const GOOGLE_IDENTITY_SCOPES = [
  "openid",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/userinfo.profile",
].join(" ");

/**
 * Fonte única da normalização do token Turnstile: trim e vazio/whitespace
 * viram `undefined` (omitido do payload). Os 5 fluxos (signUp, signIn,
 * username, reset, resend) consomem este helper — divergência num fluxo
 * não pode mais quebrar só aquele fluxo.
 */
function normalizeCaptchaToken(
  captchaToken: string | undefined,
): string | undefined {
  const normalized = captchaToken?.trim();
  return normalized ? normalized : undefined;
}

type SignOutAttemptResult =
  | { kind: "completed"; error: unknown | null }
  | { kind: "failed"; error: unknown }
  | { kind: "timeout" };

export class AuthService {
  static getEmailConfirmationRedirectUrl(): string {
    return buildPublicAbsoluteUrl(buildEmailConfirmationLoginPath());
  }

  static getEmailChangeConfirmationRedirectUrl(): string {
    return buildPublicAbsoluteUrl(buildEmailChangeConfirmationPath());
  }

  static getPasswordResetRedirectUrl(): string {
    return buildPublicAbsoluteUrl(buildPasswordRecoveryPath());
  }

  static getTermsAcceptanceRedirectUrl(): string {
    return buildPublicAbsoluteUrl(AUTH_PATHS.termsAcceptance);
  }

  static isGoogleAuthEnabled(): boolean {
    // Google faz parte do fluxo oficial de conta/acesso. Ambientes que não têm
    // o provider configurado precisam desabilitá-lo explicitamente com `false`.
    return import.meta.env.VITE_AUTH_GOOGLE_ENABLED !== "false";
  }

  static onPasswordRecovery(callback: () => void): () => void {
    let active = true;
    let delivered = false;
    const deliver = () => {
      if (!active || delivered) return;
      delivered = true;
      callback();
    };

    // Subscribe before replaying the current verified claims so a recovery
    // event that lands between those two operations cannot be lost.
    const unsubscribe = SessionService.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        deliver();
      }
    });

    void AuthRecoveryAuthority.isCurrentSessionRecovery().then((isRecovery) => {
      if (isRecovery) deliver();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }

  private static normalizeUsername(username: string): string {
    return username.trim().replace(/^@+/, "").trim().toLowerCase();
  }

  private static normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private static async assertPasswordNotCompromised(
    password: string,
  ): Promise<void> {
    const compromise = await checkPasswordCompromise(password);
    if (!compromise.blocked) return;

    throw new AuthError(
      compromise.message ??
        "Esta senha aparece em vazamentos de dados conhecidos. Escolha uma senha diferente.",
      "PASSWORD_COMPROMISED",
      400,
    );
  }

  private static async readAuthFunctionResponse(
    response: Response,
  ): Promise<UsernameLoginResponse> {
    const text = await response.text();
    if (!text) return {};

    try {
      return JSON.parse(text) as UsernameLoginResponse;
    } catch {
      return {};
    }
  }

  static async getCurrentUser(): Promise<import("./types").AuthUser | null> {
    const user = await SessionService.getCurrentUser();
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      emailConfirmed: user.emailConfirmed,
    };
  }

  static async signUp(
    data: import("./types").SignUpData,
  ): Promise<import("./types").SignUpResult> {
    if (!isCurrentTermsAcceptance(data.termsAcceptance)) {
      throw new AuthError(
        "O aceite da versão atual dos Termos de Uso é obrigatório.",
        "TERMS_ACCEPTANCE_REQUIRED",
      );
    }

    // Supabase leaked-password protection is a paid-plan capability. Keep this
    // enforcement at the canonical AuthService boundary so signup cannot bypass
    // the same compromised-password rule used by later password mutations.
    await AuthService.assertPasswordNotCompromised(data.password);

    const captchaToken = normalizeCaptchaToken(data.captchaToken);
    const { data: authData, error } = await supabase.auth.signUp({
      email: AuthService.normalizeEmail(data.email),
      password: data.password,
      options: {
        data: {
          name: data.name,
          display_name: data.name,
          handle: data.handle || undefined,
          terms_accepted: data.termsAcceptance.accepted,
          terms_version: data.termsAcceptance.version,
        },
        emailRedirectTo: AuthService.getEmailConfirmationRedirectUrl(),
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (error) throw error;

    const requiresEmailConfirmation = authData?.session == null;
    if (!requiresEmailConfirmation) {
      // A conta já existe e a sessão já foi emitida. A sincronização de perfil
      // é best-effort: o primeiro acesso tem recuperação própria para perfil
      // ainda em criação e jamais deve transformar signup concluído em falso erro.
      try {
        await SessionService.refreshSession();
      } catch (refreshError) {
        logger.warn("AuthService.signUp session refresh deferred to first access", {
          error:
            refreshError instanceof Error
              ? refreshError.message
              : String(refreshError),
        });
      }
    }

    return { requiresEmailConfirmation };
  }

  static async signIn(data: import("./types").SignInData): Promise<void> {
    const captchaToken = normalizeCaptchaToken(data.captchaToken);
    const { error } = await supabase.auth.signInWithPassword({
      email: AuthService.normalizeEmail(data.email),
      password: data.password,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    });

    if (error) {
      if (import.meta.env.DEV) {
        logger.error("Erro no login", {
          message: error.message,
          status: error.status,
          code: error.code,
        });
      }
      throw error;
    }
  }

  static async signInWithUsername(
    data: import("./types").SignInWithUsernameData,
  ): Promise<void> {
    const username = AuthService.normalizeUsername(data.username);
    if (!username) {
      throw new Error("E-mail, usuário ou senha incorretos.");
    }

    const captchaToken = normalizeCaptchaToken(data.captchaToken);
    const response = await fetch(buildSupabaseFunctionUrl("auth-username-login"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: PUBLIC_SUPABASE_CONFIG.publishableKey,
      },
      body: JSON.stringify({
        username,
        password: data.password,
        ...(captchaToken ? { captchaToken } : {}),
      }),
      signal: AbortSignal.timeout(AUTH_USERNAME_LOGIN_TIMEOUT_MS),
    });

    const payload = await AuthService.readAuthFunctionResponse(response);

    if (!response.ok) {
      throw new Error(payload.error || "Invalid login credentials");
    }

    const accessToken = payload.session?.access_token;
    const refreshToken = payload.session?.refresh_token;
    if (!accessToken || !refreshToken) {
      throw new Error("Resposta de login inválida.");
    }

    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    if (error) throw error;
    // setSession emits the canonical auth-state event. SessionService owns the
    // resulting SessionState/profile hydration; a second explicit refresh here
    // could turn a valid authentication into a false login failure.
  }

  static async signInWithGoogle(): Promise<void> {
    if (!AuthService.isGoogleAuthEnabled()) {
      throw new Error("Login com Google não está disponível neste ambiente.");
    }

    // Supabase Auth is the single authority for Google sign-in. Start the
    // redirect immediately: a preliminary /auth/v1/settings probe or browser
    // GIS token exchange adds latency and creates a second auth path without
    // adding authority. PKCE state/verifier handling stays inside Supabase Auth.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: AuthService.getTermsAcceptanceRedirectUrl(),
        // Explicitly request only the identity data required by Achegue-se.
        // Some Google Workspace tenants require the email scope explicitly.
        scopes: GOOGLE_IDENTITY_SCOPES,
      },
    });
    if (error) throw error;
  }

  private static async clearLocalAuthStorage(): Promise<void> {
    const storage = createBrowserAuthStorage();
    await storage.removeItem(AUTH_STORAGE_KEY);
    await storage.removeItem(`${AUTH_STORAGE_KEY}-code-verifier`);

    const remainingSession = await storage.getItem(AUTH_STORAGE_KEY);
    if (remainingSession !== null) {
      throw new Error("Não foi possível encerrar a sessão local com segurança.");
    }
  }

  static async signOut(): Promise<void> {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<SignOutAttemptResult>((resolve) => {
      timeoutHandle = setTimeout(
        () => resolve({ kind: "timeout" }),
        SIGN_OUT_TIMEOUT_MS,
      );
    });

    const signOutPromise: Promise<SignOutAttemptResult> = supabase.auth
      .signOut({ scope: "local" })
      .then(({ error }) => ({ kind: "completed" as const, error }))
      .catch((error: unknown) => ({ kind: "failed" as const, error }));

    const result = await Promise.race([signOutPromise, timeoutPromise]);
    if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);

    const completedSuccessfully =
      result.kind === "completed" && !result.error;

    // Supabase may report a successful local sign-out before custom browser
    // storage has been fully reconciled. Always finalize the local boundary
    // before allowing navigation so a reload cannot restore a stale session.
    await AuthService.clearLocalAuthStorage();
    recoverForcedLocalSignOut();

    if (completedSuccessfully) return;

    logger.warn("AuthService.signOut recovered with local auth cleanup", {
      reason: result.kind,
    });
  }

  /**
   * Revoga sessões diferentes da sessão atual. A sessão deste navegador é
   * preservada pelo escopo `others`; em caso de falha, não alteramos storage
   * local nem exibimos falso sucesso.
   */
  static async signOutOtherSessions(): Promise<void> {
    const { error } = await supabase.auth.signOut({ scope: "others" });
    if (error) throw error;
  }

  static async resetPassword(email: string, captchaToken?: string): Promise<void> {
    const normalizedCaptchaToken = normalizeCaptchaToken(captchaToken);
    const { error } = await supabase.auth.resetPasswordForEmail(AuthService.normalizeEmail(email), {
      redirectTo: AuthService.getPasswordResetRedirectUrl(),
      ...(normalizedCaptchaToken ? { captchaToken: normalizedCaptchaToken } : {}),
    });
    if (error) throw error;
  }

  static async resetPasswordByIdentifier(
    identifier: string,
    captchaToken?: string,
  ): Promise<void> {
    const parsedIdentifier = parseAuthIdentifier(identifier);

    if (!parsedIdentifier) {
      throw new Error("Informe seu e-mail cadastrado.");
    }

    if (parsedIdentifier.kind === "email") {
      await AuthService.resetPassword(parsedIdentifier.value, captchaToken);
      return;
    }

    throw new Error("Para recuperar senha, informe o e-mail cadastrado.");
  }

  static async resendConfirmationEmail(
    email: string,
    captchaToken?: string,
  ): Promise<void> {
    const normalizedCaptchaToken = normalizeCaptchaToken(captchaToken);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: AuthService.normalizeEmail(email),
      options: {
        emailRedirectTo: AuthService.getEmailConfirmationRedirectUrl(),
        ...(normalizedCaptchaToken
          ? { captchaToken: normalizedCaptchaToken }
          : {}),
      },
    });
    if (error) throw error;
  }

  /**
   * Sends the Supabase reauthentication nonce required by the project's
   * `secure_password_change` policy. The nonce itself is never persisted by
   * the application and must be supplied back by the user for the update.
   */
  static async requestPasswordReauthentication(): Promise<void> {
    const { error } = await supabase.auth.reauthenticate();
    if (error) throw error;
  }

  /**
   * Ordinary authenticated-account password mutation. Reauthentication policy
   * is enforced by Supabase and the caller can provide the nonce when required.
   * Recovery flows must use updateRecoveredPassword() instead.
   */
  static async updatePassword(newPassword: string, nonce?: string): Promise<void> {
    await AuthService.assertPasswordNotCompromised(newPassword);

    const normalizedNonce = nonce?.trim();
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
      ...(normalizedNonce ? { nonce: normalizedNonce } : {}),
    });
    if (error) throw error;
  }

  /**
   * Password mutation for the public recovery flow. URL/query markers are not
   * authority: the current verified JWT must still advertise AMR=recovery at
   * mutation time. Recovery implies a possibly compromised account, so a
   * successful mutation first revokes other sessions (scope "others", while
   * the recovery session is still valid) and then disposes the temporary
   * local session. Already-issued access JWTs remain valid until expiry
   * (<=1h); revocation kills the refresh/session chain. Failures after the
   * password changed are declared partial success, never fake success.
   */
  static async updateRecoveredPassword(newPassword: string): Promise<void> {
    const isRecoverySession =
      await AuthRecoveryAuthority.isCurrentSessionRecovery();
    if (!isRecoverySession) {
      throw new AuthError(
        "Este link de recuperação não é mais válido. Solicite um novo link.",
        "RECOVERY_SESSION_REQUIRED",
        401,
      );
    }

    // Recovery is a privileged password mutation too. Verify authority first,
    // then enforce the canonical compromised-password rule before Supabase can
    // persist the replacement password.
    await AuthService.assertPasswordNotCompromised(newPassword);

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;

    // The password already changed: from here on, failures are partial
    // success. Revoke other sessions first, while the recovery session is
    // still valid, then dispose it locally even if revocation failed so the
    // temporary session never stays alive.
    let revokeError: unknown;
    try {
      await AuthService.signOutOtherSessions();
    } catch (caught) {
      revokeError = caught;
      logger.error(
        "AuthService.updateRecoveredPassword other sessions revoke failed after password update",
        {
          error: caught instanceof Error ? caught.message : String(caught),
        },
      );
    }

    // Recovery is a temporary authentication path, not a durable app login.
    let disposalError: unknown;
    try {
      await AuthService.signOut();
    } catch (caught) {
      disposalError = caught;
      logger.error(
        "AuthService.updateRecoveredPassword recovery session disposal failed after password update",
        {
          error: caught instanceof Error ? caught.message : String(caught),
        },
      );
    }

    if (revokeError !== undefined) {
      throw new AuthError(
        "Sua senha foi atualizada, mas não conseguimos encerrar as sessões de outros dispositivos. Entre e use 'encerrar outras sessões' em Conta > Segurança.",
        "RECOVERY_OTHER_SESSIONS_REVOKE_FAILED",
        500,
      );
    }
    if (disposalError !== undefined) {
      throw new AuthError(
        "Sua senha foi atualizada, mas não conseguimos encerrar a sessão temporária com segurança.",
        "RECOVERY_SESSION_DISPOSAL_FAILED",
        500,
      );
    }
  }

  /**
   * Solicita a troca do e-mail de autenticação. A confirmação e a política de
   * secure email change pertencem ao Supabase Auth; a UI não deve assumir que
   * o e-mail mudou antes de uma sessão futura refletir o valor confirmado.
   */
  static async updateEmail(newEmail: string): Promise<void> {
    const email = newEmail.trim();
    if (!email) throw new Error("Informe o novo e-mail.");

    const { error } = await supabase.auth.updateUser(
      { email },
      { emailRedirectTo: AuthService.getEmailChangeConfirmationRedirectUrl() },
    );
    if (error) throw error;
  }
}
