/**
 * AuthTurnstileGate
 * SSOT do desafio Cloudflare Turnstile nas telas de autenticação.
 *
 * - Só é ativado quando `VITE_TURNSTILE_SITE_KEY` está configurado.
 * - Quando desativado, `enabled = false` e o gate não bloqueia o submit
 *   (compat com ambientes de dev / preview sem a chave).
 */
import { TurnstileWidget } from "@/shared/components/security/TurnstileWidget";
import { cn } from "@/shared/utils/cn";

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "").trim();

export interface AuthTurnstileGateProps {
  onVerify: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  /** Sinal de useAuthTurnstile.reset(): token consumido/expirado re-desafia. */
  resetSignal?: number;
  action?: string;
  className?: string;
}

export function AuthTurnstileGate({
  onVerify,
  onExpire,
  onError,
  resetSignal,
  action,
  className,
}: AuthTurnstileGateProps) {
  if (!SITE_KEY) return null;
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-1 rounded-2xl border border-territory-border/60 bg-territory-surface/60 p-3",
        className,
      )}
      data-testid="auth-turnstile-gate"
    >
      <TurnstileWidget
        siteKey={SITE_KEY}
        onVerify={onVerify}
        onExpire={onExpire}
        onError={onError}
        resetSignal={resetSignal}
        action={action}
      />
      <p className="text-xs text-territory-muted">
        Protegido por Cloudflare Turnstile
      </p>
    </div>
  );
}
