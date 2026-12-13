/**
 * qaWriteGate — portão de escrita do Q&A da comunidade (onda 21)
 *
 * Juiz único dos textos e da categoria que CommunityQAService grava em
 * community_questions / question_answers. Os números e o conjunto não são
 * inventados: são o contrato que o próprio módulo já declara —
 * - formulário de pergunta (RecomendacaoForm): título maxLength 200,
 *   descrição maxLength 500, descrição opcional ("Detalhes (opcional)");
 * - formulário de resposta (AnswerForm): texto com slice(0, 500);
 * - prefill da taxonomia (buildRecommendationPrefillFromSearchParams):
 *   os mesmos 200/500 e a categoria julgada pelo conjunto canônico;
 * - categoria: RECOMMENDATION_CATEGORY_IDS (o seletor só oferece esses
 *   ids e os filtros da lista só casam esses ids + "todos" — fora do
 *   conjunto a pergunta nasce órfã).
 * O banco não salva a escrita: as colunas são TEXT sem CHECK de
 * comprimento na linhagem. Sem este portão, quem chama o serviço direto
 * gravava título vazio/gigante, categoria inexistente e resposta gigante.
 */

import { RECOMMENDATION_CATEGORY_IDS } from "@/shared/taxonomy/recommendations";

export const QUESTION_TITLE_MAX_LENGTH = 200;
export const QUESTION_DESCRIPTION_MAX_LENGTH = 500;
export const ANSWER_CONTENT_MAX_LENGTH = 500;

const RECOMMENDATION_CATEGORY_SET: ReadonlySet<string> = new Set(
  RECOMMENDATION_CATEGORY_IDS,
);

export function assertValidQuestionTitle(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Título da pergunta inválido.");
  }
  const title = raw.trim();
  if (title.length === 0) {
    throw new Error("Título da pergunta é obrigatório.");
  }
  if (title.length > QUESTION_TITLE_MAX_LENGTH) {
    throw new Error(
      `Título da pergunta deve ter no máximo ${QUESTION_TITLE_MAX_LENGTH} caracteres.`,
    );
  }
  return title;
}

export function sanitizeQuestionDescription(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw !== "string") {
    throw new Error("Descrição da pergunta inválida.");
  }
  const description = raw.trim();
  if (description.length > QUESTION_DESCRIPTION_MAX_LENGTH) {
    throw new Error(
      `Descrição da pergunta deve ter no máximo ${QUESTION_DESCRIPTION_MAX_LENGTH} caracteres.`,
    );
  }
  return description;
}

export function assertValidQuestionCategory(raw: unknown): string {
  if (typeof raw !== "string" || !RECOMMENDATION_CATEGORY_SET.has(raw)) {
    throw new Error("Categoria da pergunta inválida.");
  }
  return raw;
}

export function assertValidAnswerContent(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Texto da resposta inválido.");
  }
  const content = raw.trim();
  if (content.length === 0) {
    throw new Error("Texto da resposta é obrigatório.");
  }
  if (content.length > ANSWER_CONTENT_MAX_LENGTH) {
    throw new Error(
      `Texto da resposta deve ter no máximo ${ANSWER_CONTENT_MAX_LENGTH} caracteres.`,
    );
  }
  return content;
}

export function assertValidAnswerQuestionId(raw: unknown): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error("Pergunta da resposta é obrigatória.");
  }
  return raw;
}
