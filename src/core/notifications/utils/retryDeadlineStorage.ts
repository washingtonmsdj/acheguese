/**
 * Persistência do prazo absoluto da contagem regressiva (rate limit /
 * horário silencioso) em sessionStorage.
 *
 * Sem isso, recarregar a página ou remontar o hook zerava a contagem e o
 * usuário tentava de novo na hora, batendo no limite outra vez — a UI
 * mentia que já podia tentar. sessionStorage (não localStorage): o prazo
 * morre com a aba, igual à sessão; não vaza pra outra sessão do navegador.
 *
 * Chave por canal + usuário: trocar de conta na mesma aba não herda a
 * espera da conta anterior. Prazo expirado/inválido é descartado na
 * leitura, nunca ressuscita contagem negativa.
 */

const MAX_DEADLINE_AHEAD_MS = 12 * 60 * 60 * 1000;

export function retryDeadlineStorageKey(channel: string, userId: string): string {
  return `achegue-se:retry-deadline:${channel}:${userId}`;
}

function safeSessionStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Lê o prazo salvo; null se ausente, inválido, expirado ou longe demais. */
export function readRetryDeadline(
  channel: string,
  userId: string | undefined,
  nowMs: number = Date.now(),
): number | null {
  if (!userId) return null;
  const storage = safeSessionStorage();
  if (!storage) return null;
  const key = retryDeadlineStorageKey(channel, userId);
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  const deadlineMs = Number(raw);
  if (
    !Number.isFinite(deadlineMs) ||
    deadlineMs <= nowMs ||
    deadlineMs - nowMs > MAX_DEADLINE_AHEAD_MS
  ) {
    clearRetryDeadline(channel, userId);
    return null;
  }
  return deadlineMs;
}

/** Salva o prazo absoluto; prazo inválido/expirado limpa em vez de gravar. */
export function writeRetryDeadline(
  channel: string,
  userId: string | undefined,
  deadlineMs: number | null,
  nowMs: number = Date.now(),
): void {
  if (!userId) return;
  if (
    deadlineMs === null ||
    !Number.isFinite(deadlineMs) ||
    deadlineMs <= nowMs
  ) {
    clearRetryDeadline(channel, userId);
    return;
  }
  const storage = safeSessionStorage();
  if (!storage) return;
  try {
    storage.setItem(
      retryDeadlineStorageKey(channel, userId),
      String(Math.round(deadlineMs)),
    );
  } catch {
    // Armazenamento bloqueado/cheio: a contagem em memória continua valendo.
  }
}

export function clearRetryDeadline(
  channel: string,
  userId: string | undefined,
): void {
  if (!userId) return;
  const storage = safeSessionStorage();
  if (!storage) return;
  try {
    storage.removeItem(retryDeadlineStorageKey(channel, userId));
  } catch {
    // Sem armazenamento, nada a limpar.
  }
}
