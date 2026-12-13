/**
 * Rate-limit (429) e horário silencioso (403 quiet_hours) das Edge Functions
 * de push/e-mail devolvem `retryAfter`/`retry_after` (segundos) + `retry_at`
 * (ISO) + header `Retry-After`. Antes os serviços liam só a mensagem e
 * descartavam o tempo: o usuário via erro genérico em inglês e tentava de
 * novo na hora, batendo no limite outra vez.
 *
 * Quiet hours pode durar a noite inteira (~9h): o teto precisa cobrir isso,
 * senão a contagem regressiva mente e libera antes da janela abrir.
 */

const MAX_RETRY_AFTER_SECONDS = 12 * 60 * 60;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function clampRetrySeconds(seconds: number): number {
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.ceil(seconds));
}

/** Extrai retryAfter/retry_after (ou retry_at ISO) do corpo; null se inválido. */
export function parseRetryAfterSeconds(
  payload: unknown,
  nowMs: number = Date.now(),
): number | null {
  if (!isRecord(payload)) return null;

  for (const key of ["retryAfter", "retry_after"] as const) {
    const raw = payload[key];
    const seconds =
      typeof raw === "number"
        ? raw
        : typeof raw === "string" && raw.trim() !== ""
          ? Number(raw)
          : NaN;
    if (Number.isFinite(seconds) && seconds > 0) {
      return clampRetrySeconds(seconds);
    }
  }

  const retryAt = payload["retry_at"] ?? payload["retryAt"];
  if (typeof retryAt === "string" && retryAt.trim() !== "") {
    const atMs = Date.parse(retryAt);
    if (Number.isFinite(atMs) && atMs > nowMs) {
      return clampRetrySeconds((atMs - nowMs) / 1000);
    }
  }

  return null;
}

/** Duração legível em PT-BR: segundos, minutos ou horas, sem "3600 segundos". */
export function formatRetryDuration(seconds: number): string {
  const total = Math.max(1, Math.ceil(seconds));
  if (total < 60) return total === 1 ? "1 segundo" : `${total} segundos`;

  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;

  if (hours > 0) {
    const hourLabel = hours === 1 ? "1 hora" : `${hours} horas`;
    if (minutes === 0) return hourLabel;
    return `${hourLabel} e ${minutes === 1 ? "1 minuto" : `${minutes} minutos`}`;
  }
  const minuteLabel = minutes === 1 ? "1 minuto" : `${minutes} minutos`;
  if (rest === 0) return minuteLabel;
  return `${minuteLabel} e ${rest === 1 ? "1 segundo" : `${rest} segundos`}`;
}

/** Mensagem amigável em PT-BR dizendo quanto esperar, nunca o cru do provedor. */
export function retryAfterMessage(seconds: number): string {
  return `Muitas tentativas. Aguarde ${formatRetryDuration(seconds)} e tente de novo.`;
}

/** Mensagem de horário silencioso com o tempo real até a janela abrir. */
export function quietHoursRetryMessage(seconds: number): string {
  return `Horário silencioso ativo. As notificações voltam em ${formatRetryDuration(seconds)}.`;
}

/**
 * Segundos restantes da contagem regressiva da UI a partir do prazo absoluto.
 * Prazo (não decremento) pra aba suspensa/relógio não dessincronizar.
 */
export function retryCountdownRemaining(
  deadlineMs: number | null,
  nowMs: number = Date.now(),
): number {
  if (deadlineMs === null || !Number.isFinite(deadlineMs)) return 0;
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}
