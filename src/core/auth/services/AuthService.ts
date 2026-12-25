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
import { SessionState } from "@/core/session/state/SessionState";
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
  // Payload de rede: os tipos declarados não provam a forma em runtime.
  // Tokens/erro só são aceitos após validação explícita de string.
  session?: {
    access_token?: unknown;
    refresh_token?: unknown;
  };
  error?: unknown;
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


  /**
   * Mutações de credencial são amarradas à conta da sessão (SSOT
   * SessionState) no início da operação: troca de conta/logout durante uma
   * etapa assíncrona (ex.: checagem HIBP) nunca pode aplicar a mutação na
   * conta que assumiu a sessão, nem reportar sucesso no contexto errado.
   */
  private static requireSessionUserId(): string {
    const userId = SessionState.getState().user?.id;
    if (!userId) {
      throw new AuthError(
        "Sua sessão expirou. Entre novamente para continuar.",
        "AUTH_SESSION_REQUIRED",
        401,
      );
    }
    return userId;
  }

  private static assertSameSessionUser(userId: string): void {
    if (SessionState.getState().user?.id !== userId) {
      throw new AuthError(
        "A conta da sessão mudou durante a operação. Confira a conta atual e tente novamente.",
        "AUTH_ACCOUNT_CHANGED",
        409,
      );
    }
  }

  private static assertMutationProof(
    data: { user?: { id?: string } | null } | null | undefined,
    userId: string,
  ): void {
    if (data?.user?.id !== userId) {
      throw new AuthError(
        "Não conseguimos confirmar a alteração na sua conta. Confira a conta atual e tente novamente.",
        "AUTH_MUTATION_UNPROVEN",
        502,
      );
    }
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

    // Erro ausente não é prova de conta criada: sem usuário, a UI navegaria
    // para "confirme seu e-mail" ou para o primeiro acesso aguardando uma
    // conta/sessão inexistente. Havendo sessão, ela precisa ser do mesmo
    // usuário retornado. Falha do provedor (502), nunca sucesso presumido.
    const signedUpUserId = authData?.user?.id;
    const sessionUserId = authData?.session?.user?.id;
    if (
      !signedUpUserId ||
      (authData?.session != null && sessionUserId !== signedUpUserId)
    ) {
      throw new AuthError(
        "Não foi possível concluir o cadastro. Tente novamente.",
        "SIGNUP_USER_MISSING",
        502,
      );
    }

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
    const { data: authData, error } = await supabase.auth.signInWithPassword({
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

    // Erro ausente não é prova de login: sem usuário+sessão nenhuma sessão
    // será publicada e a tela ficaria em estado busy sem erro. Falha do
    // provedor (502), nunca "credenciais incorretas".
    if (!authData?.user || !authData.session) {
      throw new AuthError(
        "Não foi possível concluir o login. Tente novamente.",
        "LOGIN_SESSION_MISSING",
        502,
      );
    }
  }

  static async signInWithUsername(
    data: import("./types").SignInWithUsernameData,
  ): Promise<void> {
    // SSOT: a mesma regra de identificador da tela de login. Username fora
    // do formato canônico nunca chega à Edge Function nem consome captcha
    // no servidor; a resposta segue genérica (sem enumerar contas).
    const parsedUsername = parseAuthIdentifier(data.username);
    if (!parsedUsername || parsedUsername.kind !== "username") {
      throw new Error("E-mail, usuário ou senha incorretos.");
    }
    const username = parsedUsername.value;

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
      const brokerError =
        typeof payload.error === "string" ? payload.error.trim() : "";
      if (brokerError) throw new Error(brokerError);
      // Sem corpo de erro, só 400/401 provam credencial recusada. Gateway
      // fora (5xx), limite (429) ou broker ausente são falha operacional e
      // nunca devem culpar a senha na tela.
      if (response.status === 400 || response.status === 401) {
        throw new Error("Invalid login credentials");
      }
      if (response.status === 429) {
        throw new AuthError(
          "Muitas tentativas. Aguarde um pouco antes de tentar novamente.",
          "LOGIN_RATE_LIMITED",
          429,
        );
      }
      throw new AuthError(
        "Não foi possível concluir o login. Tente novamente.",
        "LOGIN_SESSION_MISSING",
        502,
      );
    }

    const accessToken = payload.session?.access_token;
    const refreshToken = payload.session?.refresh_token;
    if (
      typeof accessToken !== "string" ||
      !accessToken ||
      typeof refreshToken !== "string" ||
      !refreshToken
    ) {
      throw new AuthError(
        "Não foi possível concluir o login. Tente novamente.",
        "LOGIN_SESSION_MISSING",
        502,
      );
    }

    const { data: authData, error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    if (error) throw error;

    // Erro ausente não é prova de login (mesma regra do e-mail/Google):
    // sem usuário+sessão publicados a tela ficaria em busy sem erro.
    if (
      !authData?.user?.id ||
      typeof authData.session?.access_token !== "string" ||
      !authData.session.access_token ||
      typeof authData.session?.refresh_token !== "string" ||
      !authData.session.refresh_token
    ) {
      throw new AuthError(
        "Não foi possível concluir o login. Tente novamente.",
        "LOGIN_SESSION_MISSING",
        502,
      );
    }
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
    const { data: oauthData, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: AuthService.getTermsAcceptanceRedirectUrl(),
        // Explicitly request only the identity data required by Achegue-se.
        // Some Google Workspace tenants require the email scope explicitly.
        scopes: GOOGLE_IDENTITY_SCOPES,
      },
    });
    if (error) throw error;

    // Sem URL de redirect nenhum fluxo OAuth foi iniciado; resolver aqui
    // deixaria a tela em estado busy aguardando uma navegação inexistente.
    if (!oauthData?.url) {
      throw new AuthError(
        "Não foi possível iniciar o login com Google. Tente novamente.",
        "LOGIN_REDIRECT_MISSING",
        502,
      );
    }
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

  private static signOutInFlight: Promise<void> | null = null;

  /**
   * Logout é single-flight na fronteira canônica: cliques concorrentes em
   * superfícies diferentes compartilham a mesma tentativa. Sem isso, duas
   * limpezas locais disputavam storage/listener e um chamador podia receber
   * sucesso enquanto o outro falhava ao encerrar a sessão local.
   */
  static async signOut(): Promise<void> {
    if (AuthService.signOutInFlight) return AuthService.signOutInFlight;

    const operation = AuthService.performSignOut();
    AuthService.signOutInFlight = operation;
    try {
      await operation;
    } finally {
      if (AuthService.signOutInFlight === operation) {
        AuthService.signOutInFlight = null;
      }
    }
  }

  private static async performSignOut(): Promise<void> {
    // Push deste navegador é da conta que sai: desanexa (servidor +
    // navegador) enquanto a auth ainda vale, para o próximo usuário do
    // dispositivo não receber notificações do anterior. Best-effort:
    // falha aqui nunca bloqueia o logout, e o endpoint morre no
    // navegador mesmo se o servidor não confirmar.
    try {
      const { PushService } = await import(
        "@/core/notifications/services/PushService"
      );
      const detached = await PushService.detachCurrentBrowserSubscription();
      if (!detached.success) {
        logger.warn("Push detach on signOut not fully confirmed", {
          message: detached.error,
        });
      }
    } catch (error) {
      logger.warn("Push detach on signOut failed", {
        message: error instanceof Error ? error.message : String(error),
      });
    }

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
    const userId = AuthService.requireSessionUserId();
    const { error } = await supabase.auth.signOut({ scope: "others" });
    if (error) throw error;
    AuthService.assertSameSessionUser(userId);
  }

  /**
   * Trocar a senha precisa derrubar as outras sessões: sem isso, uma sessão
   * roubada sobrevive à troca (inclusive à recuperação). A sessão atual é
   * preservada pelo escopo `others`. Falha aqui é sucesso parcial honesto —
   * a senha já mudou, então o erro diz isso e aponta a revogação manual,
   * nunca finge que a troca falhou nem que tudo foi encerrado.
   */
  private static async revokeOtherSessionsAfterPasswordChange(): Promise<void> {
    try {
      await AuthService.signOutOtherSessions();
    } catch (revokeError) {
      logger.error(
        "AuthService password changed but other sessions were not revoked",
        {
          error:
            revokeError instanceof Error
              ? revokeError.message
              : String(revokeError),
        },
      );
      throw new AuthError(
        "Sua senha foi alterada, mas não conseguimos encerrar as outras sessões. Entre e use \u201cEncerrar outras sessões\u201d em Conta > Segurança.",
        "PASSWORD_CHANGED_SESSION_REVOKE_FAILED",
        500,
      );
    }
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
    const userId = AuthService.requireSessionUserId();
    const { error } = await supabase.auth.reauthenticate();
    if (error) throw error;
    AuthService.assertSameSessionUser(userId);
  }

  /**
   * Ordinary authenticated-account password mutation. Reauthentication policy
   * is enforced by Supabase and the caller can provide the nonce when required.
   * Recovery flows must use updateRecoveredPassword() instead.
   */
  static async updatePassword(newPassword: string, nonce?: string): Promise<void> {
    const userId = AuthService.requireSessionUserId();
    await AuthService.assertPasswordNotCompromised(newPassword);
    // A checagem acima é assíncrona: se a sessão trocou de conta nesse
    // intervalo, a senha nova não pode cair na conta que assumiu a sessão.
    AuthService.assertSameSessionUser(userId);

    const normalizedNonce = nonce?.trim();
    const { data, error } = await supabase.auth.updateUser({
      password: newPassword,
      ...(normalizedNonce ? { nonce: normalizedNonce } : {}),
    });
    if (error) throw error;
    AuthService.assertMutationProof(data, userId);

    await AuthService.revokeOtherSessionsAfterPasswordChange();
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

    // Revogar as outras sessões exige a sessão de recuperação ainda viva;
    // só depois ela é descartada localmente. Se a revogação falhar, o
    // descarte local ainda acontece e o sucesso parcial é reportado.
    let revokeError: unknown = null;
    try {
      await AuthService.revokeOtherSessionsAfterPasswordChange();
    } catch (error) {
      revokeError = error;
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

    // Revogacao falhou e o sucesso parcial principal; descarte tambem
    // falho nao o mascara.
    if (revokeError) throw revokeError;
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
    // Mesma normalização SSOT dos demais fluxos de e-mail (login, cadastro,
    // recuperação): a fronteira canônica não depende da UI baixar a caixa.
    const email = AuthService.normalizeEmail(newEmail);
    if (!email) throw new Error("Informe o novo e-mail.");
    const userId = AuthService.requireSessionUserId();

    const { data, error } = await supabase.auth.updateUser(
      { email },
      { emailRedirectTo: AuthService.getEmailChangeConfirmationRedirectUrl() },
    );
    if (error) throw error;
    AuthService.assertMutationProof(data, userId);
  }
}
