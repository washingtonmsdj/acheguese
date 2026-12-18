/**
 * Barreiras puras das enquetes da comunidade (onda 4).
 *
 * A leitura de enquetes era fail-open: `votes`/`total_votes` aceitavam NaN,
 * Infinity, negativos e fracionários, e uma data de encerramento inválida
 * comparava como "não encerrada" — a enquete ficava aberta e votável pra
 * sempre, com percentuais NaN/negativos/>100% na tela. Aqui o dado sujo vira
 * ausência segura (0 votos, percentual 0) e data inválida encerra a enquete
 * (fail-closed), sem inventar número nenhum.
 */

export function sanitizeVoteCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

export interface PollOptionResult<T> {
  option: T;
  votes: number;
  percentage: number;
}

export interface PollResults<T> {
  options: PollOptionResult<T>[];
  totalVotes: number;
}

/**
 * Saneia votos e total e calcula percentuais consistentes: o denominador é
 * max(total declarado, soma das opções) — percentual nunca passa de 100 e a
 * soma das barras nunca promete mais votos do que o total exibido.
 */
export function resolvePollResults<T extends { votes: unknown }>(
  options: readonly T[],
  totalVotes: unknown,
): PollResults<T> {
  const sanitized = options.map((option) => ({
    option,
    votes: sanitizeVoteCount(option.votes),
  }));
  const sum = sanitized.reduce((acc, item) => acc + item.votes, 0);
  const effectiveTotal = Math.max(sanitizeVoteCount(totalVotes), sum);

  return {
    totalVotes: effectiveTotal,
    options: sanitized.map((item) => ({
      ...item,
      percentage:
        effectiveTotal > 0
          ? Math.min(100, Math.round((item.votes / effectiveTotal) * 100))
          : 0,
    })),
  };
}

export interface PollExpiry {
  /** Havia alguma data de encerramento declarada (válida ou não). */
  hasDeadline: boolean;
  /** Fail-closed: data declarada inválida conta como encerrada. */
  expired: boolean;
  /** Data válida resolvida, ou null quando ausente/inválida. */
  endDate: Date | null;
}

export function resolvePollExpiry(
  expiresAt?: string | null,
  endsAt?: string | null,
  now: Date = new Date(),
): PollExpiry {
  const raw = [expiresAt, endsAt].find(
    (value) => typeof value === "string" && value.trim() !== "",
  );
  if (raw === undefined) {
    return { hasDeadline: false, expired: false, endDate: null };
  }

  const endDate = new Date(raw);
  if (Number.isNaN(endDate.getTime())) {
    return { hasDeadline: true, expired: true, endDate: null };
  }

  return { hasDeadline: true, expired: endDate < now, endDate };
}

export type PollVoteBlockReason =
  | "expired"
  | "voting_in_progress"
  | "already_voted_option"
  | "already_voted_single_choice";

export interface PollVoteGate {
  allowed: boolean;
  reason?: PollVoteBlockReason;
}

/**
 * Gate puro do voto (onda 279): os toggles da criação precisam ter efeito
 * real no cliente. `allow_multiple_choice` já era suportado pelo servidor
 * (voto único por perfil+opção), mas o cliente bloqueava qualquer segundo
 * voto — a promessa do toggle não se cumpria. Aqui: múltipla escolha libera
 * votar em opções distintas (nunca repetir a mesma); escolha única mantém
 * um voto por perfil.
 */
export function resolvePollVoteGate(input: {
  allowMultipleChoice: boolean;
  selectedOptionIds: readonly string[];
  optionId: string;
  expired: boolean;
  isVoting: boolean;
}): PollVoteGate {
  if (input.expired) return { allowed: false, reason: "expired" };
  if (input.isVoting) return { allowed: false, reason: "voting_in_progress" };
  if (input.selectedOptionIds.includes(input.optionId)) {
    return { allowed: false, reason: "already_voted_option" };
  }
  if (!input.allowMultipleChoice && input.selectedOptionIds.length > 0) {
    return { allowed: false, reason: "already_voted_single_choice" };
  }
  return { allowed: true };
}

/**
 * `allow_comments=false` desativa comentários da enquete no cliente.
 * Sem enquete (post comum) comentários seguem permitidos; o enforcement
 * no servidor é bloqueio separado (migration fora do escopo da onda).
 */
export function pollCommentsAllowed(
  poll: { allow_comments: boolean } | null | undefined,
): boolean {
  return poll == null || poll.allow_comments !== false;
}
