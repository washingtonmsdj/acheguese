import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";

type GateState = "checking" | "step-up" | "unavailable" | "allowed";

/**
 * Gate universal pós-login (SSOT em MFAService): sessão AAL1 com fator
 * TOTP verificado (nextLevel=aal2) só alcança rotas protegidas depois do
 * challenge/verify que eleva a sessão a AAL2 — destrava superfícies
 * admin e o unenroll, que o SDK só permite em AAL2. Sem fator ou já
 * AAL2, o fluxo atual passa intacto. Falha ao consultar a autoridade é
 * fail-closed (erro + retry), nunca "sem MFA". O destino (deep-link)
 * é preservado: não há navegação, o conteúdo renderiza no mesmo lugar
 * após o verify. Sair da conta está sempre disponível.
 */
export function MfaStepUpGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [state, setState] = useState<GateState>("checking");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const mountedRef = useRef(true);

  const check = useCallback(async () => {
    setState("checking");
    try {
      const { mfaService } = await import("@/core/auth/services/MFAService");
      const assurance = await mfaService.getAssurance();
      if (!mountedRef.current) return;
      setState(assurance.needsStepUp ? "step-up" : "allowed");
    } catch {
      if (mountedRef.current) setState("unavailable");
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void check();
    return () => {
      mountedRef.current = false;
    };
  }, [check]);

  const handleVerify = async () => {
    const trimmed = code.trim();
    if (!/^\d{6}$/.test(trimmed) || verifying) return;
    setVerifying(true);
    setCodeError(null);
    try {
      const { mfaService } = await import("@/core/auth/services/MFAService");
      const ok = await mfaService.verifyStepUp(trimmed);
      if (!mountedRef.current) return;
      if (ok) {
        setCode("");
        setState("allowed");
        return;
      }
      setCode("");
      setCodeError("Código inválido ou expirado. Confira o aplicativo autenticador e tente novamente.");
    } catch {
      if (mountedRef.current) {
        setCodeError("Não foi possível confirmar o código agora. Tente novamente.");
      }
    } finally {
      if (mountedRef.current) setVerifying(false);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const { AuthService } = await import("@/core/auth/services/AuthService");
      await AuthService.signOut();
    } catch {
      // Mesmo se a revogação remota falhar, sair da superfície protegida.
    } finally {
      if (mountedRef.current) {
        setSigningOut(false);
        navigate("/login", { replace: true });
      }
    }
  };

  if (state === "allowed") return <>{children}</>;

  if (state === "checking") {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div role="status" aria-live="polite" className="space-y-3 text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Verificando acesso...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-4">
        <div className="space-y-1 text-center">
          <h1 className="font-heading text-xl font-bold">Confirme seu acesso</h1>
          <p className="text-sm text-muted-foreground">
            {state === "step-up"
              ? "Digite o código de 6 dígitos do seu aplicativo autenticador para continuar."
              : "Não foi possível confirmar a autenticação em duas etapas agora."}
          </p>
        </div>

        {state === "step-up" ? (
          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="mfa-step-up-code">Código de segurança</Label>
              <Input
                id="mfa-step-up-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value.replace(/\D/g, ""));
                  setCodeError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void handleVerify();
                }}
                aria-invalid={codeError ? true : undefined}
                aria-describedby={codeError ? "mfa-step-up-error" : undefined}
              />
              {codeError ? (
                <p id="mfa-step-up-error" role="alert" className="text-sm text-destructive">
                  {codeError}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              className="min-h-11 w-full"
              disabled={!/^\d{6}$/.test(code.trim()) || verifying}
              onClick={() => void handleVerify()}
            >
              {verifying ? "Confirmando..." : "Confirmar código"}
            </Button>
          </div>
        ) : (
          <Button type="button" className="min-h-11 w-full" onClick={() => void check()}>
            Tentar novamente
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          className="min-h-11 w-full"
          disabled={signingOut}
          onClick={() => void handleSignOut()}
        >
          {signingOut ? "Saindo..." : "Sair da conta"}
        </Button>
      </div>
    </div>
  );
}

export default MfaStepUpGate;
