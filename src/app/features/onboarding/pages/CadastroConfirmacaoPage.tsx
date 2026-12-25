import { useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { AuthBrandHeader } from "@/app/components/auth/AuthBrandHeader";
import { NeighborhoodHill } from "@/shared/components/branding/NeighborhoodHill";
import { AuthConceptIcon } from "@/app/components/auth/AuthConceptIcon";
import { AuthTurnstileGate } from "@/app/components/auth/AuthTurnstileGate";
import { useAuthTurnstile } from "@/app/components/auth/useAuthTurnstile";
import {
  AUTH_EMAIL_CONFIRMATION_INTENTS,
  AUTH_PATHS,
  buildLoginPath,
  buildSignupPath,
} from "@/core/auth/constants/authFlow";
import { useAuth } from "@/core/auth/hooks/useAuth";
import {
  cancelUnconfirmedEmailLoginJourney,
  completeEmailConfirmationJourney,
  getSignupConfirmationContext,
  getSignupConfirmationResendRemainingMs,
  restartEmailSignupJourney,
  startSignupConfirmationResendCooldown,
} from "@/core/auth/utils/authJourney";
import {
  getAuthErrorMessage,
  isAuthRateLimitError,
} from "@/core/auth/utils/authMessages";
import { hasPendingAuthCallbackExchange } from "@/core/auth/utils/authCallback";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { SUPPORT_PATH } from "@/shared/constants/legal";
import { useToast } from "@/shared/hooks/use-toast";
import { resolveSafeInternalPath } from "@/shared/utils/safeRedirect";

type ConfirmationState = { email?: string; redirectTo?: unknown } | null;

function getResendCooldownSeconds(): number {
  return Math.ceil(getSignupConfirmationResendRemainingMs() / 1000);
}

export default function CadastroConfirmacaoPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { resendConfirmationEmail } = useAuth();
  const { user, isLoading: sessionLoading } = useSessionContext();
  const { toast } = useToast();
  const turnstile = useAuthTurnstile();
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(getResendCooldownSeconds);
  const resendInFlight = useRef(false);

  const state = location.state as ConfirmationState;
  const journeyContext = useMemo(() => getSignupConfirmationContext(), []);
  const hasCanonicalJourneyContext =
    journeyContext.email !== null || journeyContext.intent !== null;
  const email = useMemo(
    () =>
      journeyContext.email ?? state?.email?.trim().toLowerCase() ?? null,
    [journeyContext.email, state?.email],
  );
  const redirectTo = useMemo(
    () =>
      resolveSafeInternalPath(
        hasCanonicalJourneyContext
          ? journeyContext.returnTo
          : state?.redirectTo ?? journeyContext.returnTo,
        "/",
      ),
    [hasCanonicalJourneyContext, journeyContext.returnTo, state?.redirectTo],
  );
  const startedFromLogin =
    journeyContext.intent === AUTH_EMAIL_CONFIRMATION_INTENTS.login;
  const backToLogin = buildLoginPath(redirectTo);
  const callbackExchangePending = hasPendingAuthCallbackExchange(
    location.search,
    location.hash,
  );

  // A confirmation link can be opened from an e-mail client without the
  // original React Router state or sessionStorage context. If Supabase has
  // already established the confirmed session, the callback is authoritative:
  // continue the normal first-access journey instead of showing the misleading
  // "Vamos localizar sua inscrição" fallback.
  useEffect(() => {
    if (sessionLoading || !user || !user.emailConfirmed) return;
    if (email && !callbackExchangePending) return;

    completeEmailConfirmationJourney();
    navigate(AUTH_PATHS.firstAccess, { replace: true });
  }, [
    callbackExchangePending,
    email,
    navigate,
    sessionLoading,
    user,
  ]);

  useEffect(() => {
    const syncCooldown = () => setCooldown(getResendCooldownSeconds());
    syncCooldown();
    const interval = window.setInterval(syncCooldown, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const handleResend = async () => {
    if (!email) return;
    if (cooldown > 0 || resendInFlight.current) return;
    if (!turnstile.isReady) {
      toast({
        title: "Verificação necessária",
        description: "Conclua a verificação de segurança para reenviar.",
        variant: "destructive",
      });
      return;
    }

    resendInFlight.current = true;
    setIsResending(true);
    try {
      await resendConfirmationEmail(email, turnstile.token ?? undefined);
      startSignupConfirmationResendCooldown();
      setCooldown(getResendCooldownSeconds());
      toast({
        title: "E-mail reenviado",
        description: "Confira sua caixa de entrada e também a pasta de spam.",
      });
    } catch (error) {
      if (isAuthRateLimitError(error)) {
        // O servidor é autoritativo. Se ele ainda estiver limitando o e-mail,
        // preserve uma nova janela local para impedir tentativas em sequência.
        startSignupConfirmationResendCooldown();
        setCooldown(getResendCooldownSeconds());
      }
      toast({
        title: "Não foi possível reenviar agora",
        description: getAuthErrorMessage(error),
        variant: "destructive",
      });
    } finally {
      turnstile.reset();
      resendInFlight.current = false;
      setIsResending(false);
    }
  };

  const handleChangeEmail = () => {
    if (startedFromLogin) {
      cancelUnconfirmedEmailLoginJourney();
      navigate(backToLogin, { replace: true });
      return;
    }

    restartEmailSignupJourney();
    navigate(buildSignupPath(redirectTo), { replace: true });
  };

  const resendDisabled = isResending || cooldown > 0 || !turnstile.isReady;

  return (
    <>
      <Helmet>
        <title>Confirmar e-mail | Achegue-se</title>
        <meta
          name="description"
          content="Confirme seu e-mail para ativar sua conta Achegue-se."
        />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="auth-concept-canvas community-scope community-subject min-h-[100dvh]">
        <AuthBrandHeader />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[430px] px-6 pb-5 pt-3 focus:outline-none lg:grid lg:max-w-[1180px] lg:grid-cols-[minmax(0,1fr)_430px] lg:items-center lg:gap-16 lg:px-10 lg:pb-10 lg:pt-8"
        >
          <section className="hidden lg:block" aria-label="Confirmação de e-mail">
            <h1 className="font-heading text-[46px] font-semibold leading-[1.1] tracking-[-0.02em] text-territory-ink">
              Só falta<br />confirmar<br />seu e-mail.
            </h1>
            <NeighborhoodHill className="mt-8 w-full max-w-[460px]" />
          </section>

          {!email ? (
            <section className="w-full text-center lg:rounded-2xl lg:border lg:border-territory-border lg:bg-territory-surface lg:p-8">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-warning/10 text-warning">
                <span style={{ transform: "scale(1.45)" }}><AuthConceptIcon name="info" /></span>
              </span>
              <h1 className="mt-4 font-heading text-[27px] font-semibold leading-tight tracking-[-0.02em] text-territory-ink">
                Vamos localizar sua inscrição.
              </h1>
              <p className="mx-auto mt-2 max-w-[330px] text-[13px] leading-5 text-territory-muted">
                {startedFromLogin
                  ? "O e-mail pendente não está disponível neste navegador. Volte para entrar e informe o endereço novamente."
                  : "O e-mail pendente não está disponível neste navegador. Reinicie o cadastro para informar o endereço correto, ou entre se você já confirmou a conta."}
              </p>
              <button
                type="button"
                onClick={handleChangeEmail}
                className="mt-6 h-12 w-full rounded-xl bg-territory-brand text-[14px] font-semibold text-territory-on-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {startedFromLogin ? "Voltar para entrar" : "Voltar para criar conta"}
              </button>
              <button
                type="button"
                onClick={() => navigate(backToLogin)}
                className="mx-auto mt-2 block min-h-10 rounded px-2 text-[13px] font-medium text-territory-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
              >
                Já confirmei — entrar
              </button>
              <Link
                to={SUPPORT_PATH}
                className="mx-auto mt-3 flex min-h-10 w-fit items-center gap-2 rounded px-2 text-[13px] text-territory-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
              >
                <AuthConceptIcon name="help" />
                Preciso de ajuda
              </Link>
            </section>
          ) : (
            <section className="w-full text-center lg:rounded-xl lg:border lg:border-territory-border lg:bg-territory-surface lg:p-7 lg:text-left lg:shadow-md">
              <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-territory-brand/10 text-territory-brand lg:hidden">
                <span style={{ transform: "scale(1.45)" }}><AuthConceptIcon name="mail" /></span>
              </span>
              <h1 className="mt-2 font-heading text-[29px] font-semibold leading-tight tracking-[-0.02em] text-territory-ink lg:mt-0 lg:text-[24px]">
                <span className="lg:hidden">Confira seu e-mail</span>
                <span className="hidden lg:inline">Confira sua caixa de entrada</span>
              </h1>
              <p className="mt-2 text-[14px] leading-5 text-territory-muted">
                {startedFromLogin ? "Sua conta ainda aguarda confirmação em " : "Enviamos um link para "}
                <span className="font-semibold text-territory-ink">{email}</span>.
              </p>

              <ol className="mt-6 space-y-3 text-left">
                <li className="flex items-center gap-3 text-[13px] text-territory-ink">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-territory-raised text-[13px] font-semibold text-territory-ink">1</span>
                  <span>Abra a mensagem do Achegue-se.</span>
                </li>
                <li className="flex items-center gap-3 text-[13px] text-territory-ink">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-territory-raised text-[13px] font-semibold text-territory-ink">2</span>
                  <span className="lg:hidden">Toque em Confirmar e-mail.</span>
                  <span className="hidden lg:inline">Clique em Confirmar e-mail.</span>
                </li>
                <li className="flex items-center gap-3 text-[13px] text-territory-ink">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-territory-raised text-[13px] font-semibold text-territory-ink">3</span>
                  <span>Volte para continuar.</span>
                </li>
              </ol>

              <div className="mt-6 flex items-start gap-3 rounded-xl bg-warning/10 px-4 py-3 text-left leading-[18px] lg:hidden">
                <span className="mt-0.5 text-warning"><AuthConceptIcon name="info" /></span>
                <div>
                  <p className="mb-0 text-[13px] font-semibold leading-[18px] text-territory-ink">Não encontrou?</p>
                  <p className="mb-0 text-[13px] leading-[18px] text-territory-muted">Confira a pasta de spam.</p>
                </div>
              </div>

              {turnstile.enabled ? (
                <div className="mt-4 text-left">
                  <AuthTurnstileGate
                    action="signup"
                    onVerify={turnstile.setToken}
                    onExpire={turnstile.reset}
                    onError={turnstile.reset}
                    resetSignal={turnstile.resetSignal}
                  />
                </div>
              ) : null}

              <button
                type="button"
                onClick={handleResend}
                disabled={resendDisabled}
                aria-live="polite"
                className="mt-4 h-12 w-full rounded-xl border border-territory-border bg-territory-surface text-[14px] font-semibold text-territory-ink transition-colors hover:bg-territory-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35 disabled:opacity-55 lg:mt-6"
              >
                {isResending ? "Reenviando…" : cooldown > 0 ? `Reenviar em ${cooldown}s` : "Reenviar e-mail"}
              </button>

              <button
                type="button"
                onClick={handleChangeEmail}
                className="mx-auto mt-2 block min-h-10 rounded px-2 text-[13px] font-medium text-territory-brand underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35 lg:mx-auto"
              >
                {startedFromLogin ? "Usar outro e-mail" : "Informei o e-mail errado"}
              </button>

              <p className="mt-1 hidden text-center text-[13px] text-territory-muted lg:block">
                Confira também a pasta de spam.
              </p>

              <div className="my-5 h-px bg-territory-border" />
              <div className="flex items-start gap-3 text-left text-territory-muted lg:hidden">
                <AuthConceptIcon name="clock" className="mt-0.5 text-territory-brand" />
                <p className="mb-0 text-[13px] leading-[18px]">Sua conta ainda aguarda confirmação.</p>
              </div>
              <div className="my-5 h-px bg-territory-border lg:hidden" />

              <div className="flex justify-center lg:hidden">
                <Link
                  to={SUPPORT_PATH}
                  className="flex min-h-10 items-center gap-3 rounded px-2 text-[13px] text-territory-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
                >
                  <AuthConceptIcon name="help" />
                  Preciso de ajuda
                </Link>
              </div>

              <nav aria-label="Ações de confirmação" className="hidden items-center justify-center text-[13px] text-territory-brand lg:flex">
                <Link to={SUPPORT_PATH} className="underline underline-offset-2">Ajuda</Link>
              </nav>
            </section>
          )}
        </main>
      </div>
    </>
  );
}
