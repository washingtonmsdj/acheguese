/**
 * Disjuntor do cliente para o ingest de analytics (`track_analytics_event`).
 *
 * O servidor já limita por baldes (rede/usuário/sessão, janela de 1 min —
 * ver docs/contracts/analytics-rate-limit-buckets.md), mas o cliente não
 * tinha backoff: cada rejeição virava `logger.error` e a chamada seguinte
 * saía na hora. Um loop de render chamando `trackEvent` viraria flood de
 * RPC + flood de log de erro contra um limite que só reseta na virada da
 * janela.
 *
 * Semântica:
 * - `analytics_rate_limit_exceeded` abre o disjuntor na hora: insistir
 *   dentro da janela do servidor não produz evento aceito, só ruído.
 * - Qualquer outra falha (rede, 5xx, validação) conta como falha
 *   consecutiva; {@link ANALYTICS_TRACKING_FAILURE_THRESHOLD} seguidas
 *   abrem o disjuntor. Uma falha isolada não suprime eventos legítimos.
 * - Aberto: `trackEvent` devolve erro local sem RPC e sem `logger.error`
 *   por chamada. O evento é descartado, nunca enfileirado para replay —
 *   analytics atrasado distorce a métrica e replay pós-cooldown
 *   recriaria o flood.
 * - Após o cooldown, half-open: uma única sonda passa; chamadas
 *   concorrentes seguem suprimidas. Sonda com sucesso fecha e zera o
 *   backoff; sonda com falha reabre com cooldown dobrado até o teto.
 * - Só o ingest é protegido. Leituras (`getMetrics` etc.) não passam
 *   pelo disjuntor: dashboard não pode ficar cego porque o tracking caiu.
 */

export const ANALYTICS_TRACKING_FAILURE_THRESHOLD = 3;
export const ANALYTICS_TRACKING_RATE_LIMIT_COOLDOWN_MS = 60_000;
export const ANALYTICS_TRACKING_FAILURE_COOLDOWN_MS = 30_000;
export const ANALYTICS_TRACKING_MAX_COOLDOWN_MS = 300_000;
export const ANALYTICS_TRACKING_SUSPENDED_ERROR = "analytics_tracking_suspended";

export type AnalyticsTrackingBreakerState = "closed" | "open" | "half-open";

export interface AnalyticsTrackingBreakerSnapshot {
  state: AnalyticsTrackingBreakerState;
  consecutiveFailures: number;
  suppressedEvents: number;
  retryAfterMs: number;
}

interface BreakerInternal {
  consecutiveFailures: number;
  openUntil: number;
  cooldownMs: number;
  probeInFlight: boolean;
  suppressedEvents: number;
}

const initialState = (): BreakerInternal => ({
  consecutiveFailures: 0,
  openUntil: 0,
  cooldownMs: ANALYTICS_TRACKING_FAILURE_COOLDOWN_MS,
  probeInFlight: false,
  suppressedEvents: 0,
});

let breaker: BreakerInternal = initialState();

const isRateLimitError = (message: string | null | undefined): boolean =>
  typeof message === "string" && message.includes("analytics_rate_limit_exceeded");

/**
 * Decide se a chamada pode sair. Retorna `true` para chamada normal ou
 * para a sonda half-open; `false` suprime sem RPC.
 */
export function tryAcquireAnalyticsTracking(now: number = Date.now()): boolean {
  if (breaker.openUntil === 0) return true;
  if (now < breaker.openUntil) {
    breaker.suppressedEvents += 1;
    return false;
  }
  // Cooldown vencido: half-open, uma sonda por vez.
  if (breaker.probeInFlight) {
    breaker.suppressedEvents += 1;
    return false;
  }
  breaker.probeInFlight = true;
  return true;
}

export function recordAnalyticsTrackingSuccess(): void {
  // suppressedEvents é contador da sessão: sobrevive ao fechamento para
  // a perda continuar observável depois que o tracking volta.
  breaker = { ...initialState(), suppressedEvents: breaker.suppressedEvents };
}

/**
 * Registra falha do ingest. Retorna `true` apenas na transição para
 * aberto, para o chamador logar uma vez por abertura — nunca por evento
 * suprimido.
 */
export function recordAnalyticsTrackingFailure(
  message: string | null | undefined,
  now: number = Date.now(),
): boolean {
  const wasProbe = breaker.probeInFlight;
  breaker.probeInFlight = false;
  breaker.consecutiveFailures += 1;

  if (isRateLimitError(message)) {
    // A janela do servidor é de 1 min; cooldown menor só sondaria um
    // limite ainda fechado. Rate limit repetido dobra até o teto.
    breaker.cooldownMs = Math.min(
      Math.max(breaker.cooldownMs, ANALYTICS_TRACKING_RATE_LIMIT_COOLDOWN_MS) *
        (wasProbe ? 2 : 1),
      ANALYTICS_TRACKING_MAX_COOLDOWN_MS,
    );
    breaker.openUntil = now + breaker.cooldownMs;
    return true;
  }

  if (wasProbe || breaker.consecutiveFailures >= ANALYTICS_TRACKING_FAILURE_THRESHOLD) {
    if (wasProbe) {
      breaker.cooldownMs = Math.min(breaker.cooldownMs * 2, ANALYTICS_TRACKING_MAX_COOLDOWN_MS);
    }
    breaker.openUntil = now + breaker.cooldownMs;
    return true;
  }

  return false;
}

export function getAnalyticsTrackingBreakerSnapshot(
  now: number = Date.now(),
): AnalyticsTrackingBreakerSnapshot {
  const state: AnalyticsTrackingBreakerState =
    breaker.openUntil === 0 ? "closed" : now < breaker.openUntil ? "open" : "half-open";
  return {
    state,
    consecutiveFailures: breaker.consecutiveFailures,
    suppressedEvents: breaker.suppressedEvents,
    retryAfterMs: state === "open" ? breaker.openUntil - now : 0,
  };
}

/** Somente testes: o estado é do módulo (uma aba = um disjuntor). */
export function resetAnalyticsTrackingBreakerForTests(): void {
  breaker = initialState();
}
