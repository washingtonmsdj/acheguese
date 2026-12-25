import { logger } from "@/shared/utils/logger";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, ShieldCheck } from "lucide-react";

import { AuthService } from "@/core/auth/services/AuthService";
import { mfaService } from "@/core/auth/services/MFAService";
import { useSessionContext } from "@/core/session/hooks/useSessionContext";
import { PassivePageFallback } from "@/shared/components/loading/PassivePageFallback";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";

type GateState =
  | { kind: "checking" }
  | { kind: "clear" }
  | { kind: "required"; factorId: string }
  | { kind: "unavailable" };

function challengeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (/6 dígitos/.test(message)) return message;
  if (/invalid|expired|incorrect/i.test(message)) {
    return "Código inválido ou expirado. Confira o aplicativo autenticador e tente novamente.";
  }
  return "Não foi possível verificar o código agora. Tente novamente em instantes.";
}

/**
 * Gate de desafio MFA do login (SSOT único, montado no shell de sessão).
 *
 * Sessão AAL1 com fator TOTP verificado não alcança nenhuma rota do app —
 * login por senha, OAuth, sessão restaurada ou recovery caem aqui antes do
 * conteúdo. Sem usuário não há desafio; já em AAL2 o gate é transparente.
 * Falha ao consultar a autoridade bloqueia com erro honesto (fail-closed):
 * as únicas saídas são tentar de novo, verificar o código ou encerrar a
 * sessão — nunca "continuar sem MFA".
 */
export function MfaChallengeGate({ children }: { children: ReactNode }) {
  const { user } = useSessionContext();
  const userId = user?.id ?? null;
  const [state, setState] = useState<GateState>({ kind: "checking" });
  const [code, setCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  const checkRequirement = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setState({ kind: "checking" });
    try {
      const requirement = await mfaService.getMFAChallengeRequirement();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setState(
        requirement.required && requirement.factorId
          ? { kind: "required", factorId: requirement.factorId }
          : { kind: "clear" },
      );
      setCode("");
      setFormError(null);
    } catch (error) {
      logger.error("MfaChallengeGate.checkRequirement", error);
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setState({ kind: "unavailable" });
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!userId) {
      requestIdRef.current += 1;
      setState({ kind: "clear" });
      setCode("");
      setFormError(null);
      return () => {
        mountedRef.current = false;
      };
    }
    void checkRequirement();
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, [userId, checkRequirement]);

  const handleSubmit = async () => {
    if (state.kind !== "required" || submitting || !userId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await mfaService.verifyMFAChallenge(state.factorId, code);
      // verifyMFAChallenge só resolve com a sessão em AAL2; reconsultar a
      // autoridade mantém o gate derivado do estado real, não do otimismo.
      await checkRequirement();
    } catch (error) {
      logger.error("MfaChallengeGate.verify", error);
      if (mountedRef.current) setFormError(challengeErrorMessage(error));
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setFormError(null);
    try {
      await AuthService.signOut();
      // SessionState limpa o usuário e o efeito libera o gate para o login.
    } catch (error) {
      logger.error("MfaChallengeGate.signOut", error);
      if (mountedRef.current) {
        setFormError("Não foi possível encerrar a sessão. Tente novamente.");
      }
    } finally {
      if (mountedRef.current) setSigningOut(false);
    }
  };

  if (!userId || state.kind === "clear") {
    return <>{children}</>;
  }

  if (state.kind === "checking") {
    return <PassivePageFallback />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <section
        className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm"
        aria-labelledby="mfa-challenge-title"
      >
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ShieldCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 id="mfa-challenge-title" className="text-xl font-semibold">
          Confirme sua identidade
        </h1>

        {state.kind === "required" ? (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              Sua conta tem verificação em duas etapas. Informe o código do
              aplicativo autenticador para continuar.
            </p>
            <div className="mt-5 space-y-2">
              <Label htmlFor="mfa-challenge-code">Código de verificação</Label>
              <Input
                id="mfa-challenge-code"
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") void handleSubmit();
                }}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                placeholder="000000"
                aria-invalid={formError ? true : undefined}
                aria-describedby={formError ? "mfa-challenge-error" : undefined}
                disabled={submitting || signingOut}
              />
            </div>
            {formError ? (
              <p
                id="mfa-challenge-error"
                role="alert"
                className="mt-3 text-sm text-destructive"
              >
                {formError}
              </p>
            ) : null}
            <Button
              type="button"
              className="mt-5 w-full"
              onClick={() => void handleSubmit()}
              disabled={submitting || signingOut || code.length !== 6}
            >
              {submitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Verificar e continuar
            </Button>
          </>
        ) : (
          <>
            <p role="alert" className="mt-2 text-sm text-muted-foreground">
              Não foi possível confirmar a verificação em duas etapas da sua
              conta agora. Por segurança, o acesso fica pausado até a
              confirmação.
            </p>
            {formError ? (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {formError}
              </p>
            ) : null}
            <Button
              type="button"
              className="mt-5 w-full"
              onClick={() => void checkRequirement()}
              disabled={signingOut}
            >
              Tentar novamente
            </Button>
          </>
        )}

        <Button
          type="button"
          variant="ghost"
          className="mt-2 w-full"
          onClick={() => void handleSignOut()}
          disabled={submitting || signingOut}
        >
          {signingOut ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          Sair da conta
        </Button>
      </section>
    </main>
  );
}
