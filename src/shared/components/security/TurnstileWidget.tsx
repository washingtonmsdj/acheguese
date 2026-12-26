import { useCallback, useEffect, useRef, useState } from "react";
import { TURNSTILE_CLIENT_CONFIG } from "@/shared/config/security.config";

type TurnstileRenderOptions = {
  sitekey: string;
  callback?: (token: string) => void;
  "error-callback"?: () => void;
  "expired-callback"?: () => void;
  theme?: "light" | "dark" | "auto";
  size?: "normal" | "compact" | "flexible";
  action?: string;
};

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

let scriptPromise: Promise<void> | null = null;

/** Sem resposta do script nesse prazo, a verificação é indisponível — nunca
 *  uma caixa vazia eterna que a tela lê como "conclua a verificação". */
const TURNSTILE_LOAD_TIMEOUT_MS = 15_000;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const fail = () => {
      // Falha não fica em cache: sem isto, todo retry (e toda tela nova)
      // herdava a mesma rejeição e a verificação nunca voltava.
      scriptPromise = null;
      reject(new Error("turnstile-load-failed"));
    };
    const timer = window.setTimeout(fail, TURNSTILE_LOAD_TIMEOUT_MS);
    const succeed = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src^="${TURNSTILE_CLIENT_CONFIG.scriptUrl}"]`,
    );
    if (existing) {
      existing.addEventListener("load", succeed, { once: true });
      existing.addEventListener(
        "error",
        () => {
          window.clearTimeout(timer);
          fail();
        },
        { once: true },
      );
      return;
    }
    const script = document.createElement("script");
    script.src = `${TURNSTILE_CLIENT_CONFIG.scriptUrl}?render=explicit`;
    script.async = true;
    script.defer = true;
    script.onload = succeed;
    script.onerror = () => {
      window.clearTimeout(timer);
      script.remove();
      fail();
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export type TurnstileWidgetProps = {
  siteKey: string;
  onVerify: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  /** Incrementar re-desafia o widget (token de uso único já consumido). */
  resetSignal?: number;
  action?: string;
  theme?: "light" | "dark" | "auto";
  className?: string;
};

type TurnstileStatus = "loading" | "ready" | "unavailable";

export function TurnstileWidget({
  siteKey,
  onVerify,
  onExpire,
  onError,
  resetSignal = 0,
  action,
  theme = "auto",
  className,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [status, setStatus] = useState<TurnstileStatus>("loading");
  const [attempt, setAttempt] = useState(0);

  // Callbacks sempre os da renderização atual: o widget é criado uma vez,
  // mas token/erro não podem cair no fechamento velho da primeira tela.
  const callbacksRef = useRef({ onVerify, onExpire, onError });
  callbacksRef.current = { onVerify, onExpire, onError };
  const statusRef = useRef(status);
  statusRef.current = status;
  // Sinal já vigente na montagem não é pedido novo: só incrementos contam.
  const seenResetSignalRef = useRef(resetSignal);

  useEffect(() => {
    if (resetSignal === seenResetSignalRef.current) return;
    // Consome sempre: sinal velho não pode resetar um widget recém-criado
    // pelo retry, e pós-erro não pode virar loop erro->reset->erro.
    seenResetSignalRef.current = resetSignal;
    if (statusRef.current === "unavailable") return;
    if (!widgetIdRef.current || !window.turnstile) return;
    try {
      window.turnstile.reset(widgetIdRef.current);
    } catch {
      setStatus("unavailable");
      callbacksRef.current.onError?.();
    }
  }, [resetSignal]);

  const retry = useCallback(() => {
    setStatus("loading");
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current) return;
        if (!window.turnstile) throw new Error("turnstile-unavailable");
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme,
          action,
          callback: (token) => callbacksRef.current.onVerify(token),
          "expired-callback": () => callbacksRef.current.onExpire?.(),
          "error-callback": () => {
            setStatus("unavailable");
            callbacksRef.current.onError?.();
          },
        });
        setStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        // Indisponível declarado: sem token, submit segue bloqueado nas
        // telas (fail-closed), mas a pessoa sabe que não é ela que falta
        // concluir — e tem retry real em vez de caixa vazia.
        setStatus("unavailable");
        callbacksRef.current.onError?.();
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          /* ignore */
        }
        widgetIdRef.current = null;
      }
    };
    // Recreate widget only if the site key changes or on explicit retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey, attempt]);

  return (
    <div className={className} data-testid="turnstile-widget">
      <div ref={containerRef} aria-busy={status === "loading"} />
      {status === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-territory-muted">
          Carregando a verificação de segurança… não presuma que ela já foi
          concluída.
        </p>
      ) : null}
      {status === "unavailable" ? (
        <div role="alert" className="flex flex-col items-center gap-2">
          <p
            id="turnstile-unavailable-hint"
            className="text-center text-sm text-territory-muted"
          >
            Não conseguimos carregar a verificação de segurança. Nada foi
            enviado. Se você abriu o link dentro de outro aplicativo, abra no
            Chrome ou no Safari.
          </p>
          <button
            type="button"
            onClick={retry}
            aria-describedby="turnstile-unavailable-hint"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-territory-border bg-territory-surface px-5 text-sm font-semibold text-territory-ink transition-colors hover:bg-territory-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
          >
            Tentar carregar a verificação novamente
          </button>
        </div>
      ) : null}
    </div>
  );
}
