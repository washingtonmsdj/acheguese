/**
 * driverLocationFreshness — SSOT do frescor da posição do motorista
 * (onda288B, mobilidade pausada, sem flip).
 *
 * Uma posição só pode ser afirmada "ao vivo"/atual enquanto o carimbo dela
 * estiver fresco. Posição velha continua exibível como última posição
 * conhecida, sempre rotulada com a idade real; carimbo ausente, inválido
 * ou absurdamente futuro é idade desconhecida, nunca frescor presumido.
 * Assinatura criada / canal conectado prova transporte, não posição atual.
 *
 * O teto espelha o do compartilhamento público de corrida (283B, 90 s):
 * o envio do motorista é a cada ~10 s, então 90 s são ~9 envios perdidos.
 * Autoridade/proveniência do carimbo é do servidor (broker/CAS pós-#660);
 * aqui o cliente só se recusa a afirmar o que não pode provar.
 */

export const DRIVER_LOCATION_LIVE_MAX_AGE_MS = 90_000;

/** Tolerância de relógio adiantado do aparelho/servidor antes de desconfiar. */
export const DRIVER_LOCATION_MAX_CLOCK_SKEW_MS = 30_000;

export type DriverLocationFreshness =
  | { state: 'fresh'; ageMs: number }
  | { state: 'stale'; ageMs: number }
  | { state: 'unknown'; ageMs: null };

export function assessDriverLocationFreshness(
  timestamp: string | number | null | undefined,
  nowMs: number,
): DriverLocationFreshness {
  if (timestamp == null || timestamp === '') {
    return { state: 'unknown', ageMs: null };
  }
  const capturedMs =
    typeof timestamp === 'number' ? timestamp : Date.parse(timestamp);
  if (!Number.isFinite(capturedMs) || !Number.isFinite(nowMs)) {
    return { state: 'unknown', ageMs: null };
  }
  const ageMs = nowMs - capturedMs;
  if (ageMs < -DRIVER_LOCATION_MAX_CLOCK_SKEW_MS) {
    return { state: 'unknown', ageMs: null };
  }
  const clampedAgeMs = Math.max(0, ageMs);
  return clampedAgeMs <= DRIVER_LOCATION_LIVE_MAX_AGE_MS
    ? { state: 'fresh', ageMs: clampedAgeMs }
    : { state: 'stale', ageMs: clampedAgeMs };
}

/** Idade rotulada em pt-BR para acompanhar qualquer posição exibida. */
export function formatDriverLocationAge(ageMs: number): string {
  if (!Number.isFinite(ageMs) || ageMs < 5_000) return 'agora mesmo';
  if (ageMs < 60_000) return `há ${Math.round(ageMs / 1_000)} s`;
  const minutes = Math.floor(ageMs / 60_000);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes > 0
    ? `há ${hours} h ${restMinutes} min`
    : `há ${hours} h`;
}

/**
 * Rótulo honesto da posição exibida. `hasLiveEvidence` é a evidência de
 * posição fresca recebida via realtime (não assinatura nem canal): sem ela,
 * nem posição fresca vira "ao vivo" — é só posição recente aguardando live.
 */
export function resolveDriverLocationStatusLabel(input: {
  freshness: DriverLocationFreshness;
  hasLiveEvidence: boolean;
  snapshot: boolean;
}): string {
  const { freshness, hasLiveEvidence, snapshot } = input;
  if (freshness.state === 'unknown') {
    return 'Idade da posição desconhecida';
  }
  const age = formatDriverLocationAge(freshness.ageMs);
  if (freshness.state === 'stale') {
    return `Posição desatualizada · ${age}`;
  }
  if (snapshot) return `Última posição · ${age}`;
  return hasLiveEvidence
    ? `Atualização ao vivo · ${age}`
    : `Posição recente · ${age} — aguardando atualização ao vivo`;
}
