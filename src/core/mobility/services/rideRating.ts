/**
 * Ride rating write gate (fail-closed) — onda 44.
 *
 * `RideRatingService.upsert` repassava nota, sub-notas e comentário crus
 * pra RPC `submit_ride_rating`: os chamadores conhecidos "clampam", mas
 * clamp de NaN é NaN (`Math.min(5, Math.max(1, Math.round(NaN)))`), e a
 * fronteira exportada do serviço não julgava nada — nota 0/6/fracionária/
 * NaN/ausente e comentário gigante só morriam no banco, no erro codificado
 * 22023 da RPC vigente (`ride_rating_out_of_range` /
 * `ride_rating_comment_too_long`, em inglês) ou no erro cru de cast de
 * INTEGER. Este módulo é o juiz único da escrita, com as constantes do
 * próprio contrato vigente (migration 20260717142000):
 *
 * - nota principal: inteira em [1, 5], obrigatória;
 * - sub-notas (comportamento/pontualidade/pagamento): ausentes (null) ou
 *   inteiras em [1, 5];
 * - comentário: opcional, trim, branco vira ausência (null, como o
 *   `NULLIF(trim(...))` da RPC) e teto de 600 caracteres após o trim.
 *
 * Onda 46 — o mesmo juiz passa a ser a barreira das respostas das duas
 * RPCs (antes julgadas inline no serviço, sem prova):
 *
 * - `get_ride_rating_summary` (migration 20260909171313) sempre ecoa
 *   `profile_id = p_profile_id`, inclusive no resumo neutro de quem não
 *   pode ver: identidade divergente/ausente não é o resumo pedido — o
 *   serviço adotava o `profile_id` da resposta (reputação de outra
 *   pessoa nascia como se fosse a pedida) ou caía pro pedido sem prova.
 *   Agora divergência recusa; o chamador já trata erro como "sem nota".
 * - `total_ratings` é `count(*)::integer` no jsonb (número): a coerção
 *   `Number(...)` fazia `"3"` e até `true` (=1) nascerem contagem.
 *   Contagem só nasce número inteiro >= 0; o resto é ausência (0).
 * - Média/contagem incoerentes (média > 0 sem avaliações, ou avaliações
 *   com média 0 — nota mínima é 1) viram o resumo neutro 0/0 da própria
 *   RPC, nunca reputação fabricada pela metade.
 * - `submit_ride_rating` devolve `ratingId`/`trustEventId` de linhas
 *   gravadas: id vazio/branco não prova comando nenhum e é recusado
 *   (antes só o tipo string era exigido).
 */
export const RIDE_RATING_MIN = 1;
export const RIDE_RATING_MAX = 5;
export const RIDE_RATING_COMMENT_MAX_LENGTH = 600;

function isValidRideRating(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= RIDE_RATING_MIN &&
    value <= RIDE_RATING_MAX
  );
}

export function assertValidRideRating(value: unknown): number {
  if (!isValidRideRating(value)) {
    throw new Error(
      `Nota da corrida invalida: informe um inteiro de ${RIDE_RATING_MIN} a ${RIDE_RATING_MAX}.`,
    );
  }
  return value;
}

export function assertValidRideSubRating(
  value: unknown,
  label: string,
): number | null {
  if (value === null || value === undefined) return null;
  if (!isValidRideRating(value)) {
    throw new Error(
      `Nota de ${label} invalida: informe um inteiro de ${RIDE_RATING_MIN} a ${RIDE_RATING_MAX}.`,
    );
  }
  return value;
}

export function sanitizeRideRatingComment(
  value: unknown,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new Error("Comentario da avaliacao invalido.");
  }
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > RIDE_RATING_COMMENT_MAX_LENGTH) {
    throw new Error(
      `Comentario da avaliacao muito longo: maximo de ${RIDE_RATING_COMMENT_MAX_LENGTH} caracteres.`,
    );
  }
  return trimmed;
}

export interface RideRatingCommandResult {
  ratingId: string;
  trustEventId: string;
}

export interface RideRatingSummary {
  profileId: string;
  averageRating: number;
  totalRatings: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isProvenId(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && value === value.trim();
}

/** Id da corrida julgado antes da RPC, como nota/comentário (onda 44). */
export function assertValidRideRatingRideId(value: unknown): string {
  if (!isProvenId(value)) {
    throw new Error("Identificador da corrida invalido.");
  }
  return value;
}

export function resolveRideRatingCommandResult(
  value: unknown,
): RideRatingCommandResult {
  if (!isRecord(value)) {
    throw new Error("Resposta invalida do comando de avaliacao.");
  }
  if (!isProvenId(value.ratingId) || !isProvenId(value.trustEventId)) {
    throw new Error("Resposta incompleta do comando de avaliacao.");
  }
  return { ratingId: value.ratingId, trustEventId: value.trustEventId };
}

export function resolveRideRatingSummary(
  value: unknown,
  requestedProfileId: unknown,
): RideRatingSummary {
  if (!isProvenId(requestedProfileId) || !isRecord(value)) {
    throw new Error("Resumo de avaliacoes indisponivel.");
  }
  // Identidade provada: a RPC ecoa o perfil pedido em toda resposta
  // (inclusive no resumo neutro). Outro id = resumo de outra pessoa.
  if (value.profile_id !== requestedProfileId) {
    throw new Error("Resumo de avaliacoes indisponivel.");
  }
  // Onda 307B: média/contagem fora do contrato ou incoerentes lançam —
  // resumo neutro 0/0 afirmava "sem avaliações" sobre dado sujo.
  const averageRating = value.average_rating;
  const totalRatings = value.total_ratings;
  if (
    typeof averageRating !== "number" ||
    !Number.isFinite(averageRating) ||
    averageRating < 0 ||
    averageRating > RIDE_RATING_MAX ||
    typeof totalRatings !== "number" ||
    !Number.isInteger(totalRatings) ||
    totalRatings < 0 ||
    (totalRatings === 0) !== (averageRating === 0)
  ) {
    throw new Error("Resumo de avaliacoes indisponivel.");
  }
  return { profileId: requestedProfileId, averageRating, totalRatings };
}
