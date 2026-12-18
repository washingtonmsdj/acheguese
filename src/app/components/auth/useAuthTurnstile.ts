import { useCallback, useState } from "react";

const SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "").trim();

export function useAuthTurnstile() {
  const [token, setToken] = useState<string | null>(null);
  // Token Turnstile é de uso único: limpar o estado sem re-desafiar o
  // widget deixava a tela bloqueada (isReady=false, widget "resolvido",
  // nenhum token novo até expirar/reload). reset() emite este sinal e o
  // gate repassa ao widget, que chama turnstile.reset(widgetId).
  const [resetSignal, setResetSignal] = useState(0);
  const enabled = SITE_KEY.length > 0;
  const reset = useCallback(() => {
    setToken(null);
    setResetSignal((value) => value + 1);
  }, []);
  return {
    enabled,
    token,
    setToken,
    reset,
    resetSignal,
    /** true = pode submeter (sem gate) OU já tem token válido. */
    isReady: !enabled || Boolean(token),
    siteKey: SITE_KEY,
  };
}
