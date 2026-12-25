import { POLL_LIMITS, POST_LIMITS } from "@/shared/constants/socialContent";

/**
 * Espelho cliente do contrato de `create_post_with_poll`
 * (migration 20260810151941): pergunta 8–500, 2–6 opções de 1–200
 * sem duplicata (lower+btrim) e conteúdo do post 10–5000.
 * Como o composer usa a pergunta como conteúdo do post, o mínimo
 * efetivo da pergunta é o maior dos dois mínimos.
 */
export const POLL_QUESTION_MIN_LENGTH = Math.max(
  POLL_LIMITS.MIN_QUESTION_LENGTH,
  POST_LIMITS.MIN_CONTENT_LENGTH,
);
export const POLL_QUESTION_MAX_LENGTH = Math.min(
  POLL_LIMITS.MAX_QUESTION_LENGTH,
  POST_LIMITS.MAX_CONTENT_LENGTH,
);

const charLength = (value: string) => Array.from(value).length;

/** Opções que serão enviadas: aparadas e sem vazias (mesmo filtro do publish). */
export function normalizePollOptions(options: readonly string[]): string[] {
  return options.map((option) => option.trim()).filter(Boolean);
}

/** Retorna a mensagem do primeiro erro, ou null se a enquete é publicável. */
export function validatePollDraft(
  question: string,
  options: readonly string[],
): string | null {
  const trimmedQuestion = question.trim();
  if (charLength(trimmedQuestion) < POLL_QUESTION_MIN_LENGTH) {
    return `A pergunta da enquete deve ter pelo menos ${POLL_QUESTION_MIN_LENGTH} caracteres.`;
  }
  if (charLength(trimmedQuestion) > POLL_QUESTION_MAX_LENGTH) {
    return `A pergunta da enquete deve ter no máximo ${POLL_QUESTION_MAX_LENGTH} caracteres.`;
  }

  const normalized = normalizePollOptions(options);
  if (normalized.length < POLL_LIMITS.MIN_OPTIONS) {
    return `Informe pelo menos ${POLL_LIMITS.MIN_OPTIONS} opções para a enquete.`;
  }
  if (normalized.length > POLL_LIMITS.MAX_OPTIONS) {
    return `A enquete pode ter no máximo ${POLL_LIMITS.MAX_OPTIONS} opções.`;
  }
  if (
    normalized.some(
      (option) => charLength(option) > POLL_LIMITS.MAX_OPTION_LENGTH,
    )
  ) {
    return `Cada opção da enquete deve ter no máximo ${POLL_LIMITS.MAX_OPTION_LENGTH} caracteres.`;
  }
  const unique = new Set(normalized.map((option) => option.toLowerCase()));
  if (unique.size !== normalized.length) {
    return "As opções da enquete não podem se repetir.";
  }
  return null;
}
