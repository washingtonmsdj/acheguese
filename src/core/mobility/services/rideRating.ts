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
