import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidReviewComment,
  assertValidReviewRating,
  sanitizeReviewComment,
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_RATING_MAX,
  REVIEW_RATING_MIN,
} from "../reviewRow";

/**
 * Onda 29 — nota e comentario da avaliacao com portao no app
 * (a auditoria das ondas 25–28 estendida a escrita da propria
 * avaliacao, a ultima superficie de valor livre do modulo sem
 * portao no servico). O upsertReview mandava p_rating cru e
 * p_comment so com trim pra RPC upsert_profile_review: nota
 * 0/6/fracionaria/NaN/ausente e comentario gigante passavam pelo
 * app e so morriam no banco — no erro codificado 22023 da RPC
 * vigente ('review_rating_out_of_range'/'review_comment_too_long',
 * em ingles) ou no erro cru das constraints da tabela (23514/
 * 23502) — vazando pro autor em vez da mensagem em PT.
 * O contrato: a nota nasce na coluna com CHECK inline desde a
 * criacao da tabela (20260412000000: rating INTEGER NOT NULL
 * CHECK (rating BETWEEN 1 AND 5)); a RPC vigente
 * (private.upsert_professional_profile_review, 20260718181000)
 * repete a faixa e limita o comentario a 1000 caracteres apos o
 * trim, tratando branco como ausencia (NULLIF(trim(...), '')).
 * A leitura (normalizeReviewRow) devolvia o comentario cru.
 * Diferente da nota, ausencia de comentario e legitima: a coluna
 * e nullable e a RPC a converte em NULL. Nenhum numero novo:
 * 1/5 sao a CHECK da tabela e 1000 e o teto da RPC.
 */

const foundationMigration = readFileSync(
  "supabase/migrations/20260412000000_create_core_identity_business_foundation.sql",
  "utf8",
);
const rpcMigration = readFileSync(
  "supabase/migrations/20260718181000_extract_professional_review_core_command.sql",
  "utf8",
);
const mutationsSource = readFileSync(
  "src/core/reviews/services/reviews.mutations.ts",
  "utf8",
);
const reviewRowSource = readFileSync(
  "src/core/reviews/services/reviewRow.ts",
  "utf8",
);

describe("reviewRatingComment onda29 — contrato e o do proprio banco", () => {
  it("limites 1/5/1000 travados contra a CHECK da tabela e a RPC vigente", () => {
    expect(REVIEW_RATING_MIN).toBe(1);
    expect(REVIEW_RATING_MAX).toBe(5);
    expect(REVIEW_COMMENT_MAX_LENGTH).toBe(1000);
    expect(foundationMigration).toContain(
      "rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5)",
    );
    expect(rpcMigration).toContain("IF p_rating NOT BETWEEN 1 AND 5 THEN");
    expect(rpcMigration).toContain("'review_rating_out_of_range'");
    expect(rpcMigration).toContain("char_length(v_comment) > 1000");
    expect(rpcMigration).toContain("'review_comment_too_long'");
  });

  it("a RPC trata comentario em branco como ausencia (NULLIF apos o trim)", () => {
    expect(rpcMigration).toContain(
      "NULLIF(trim(COALESCE(p_comment, '')), '')",
    );
  });
});

describe("reviewRatingComment onda29 — portao da nota", () => {
  it("ausencia, tipo errado e NaN sao invalidos", () => {
    expect(() => assertValidReviewRating(undefined)).toThrow(
      "A nota da avaliacao e invalida.",
    );
    expect(() => assertValidReviewRating(null)).toThrow(
      "A nota da avaliacao e invalida.",
    );
    expect(() => assertValidReviewRating("5")).toThrow(
      "A nota da avaliacao e invalida.",
    );
    expect(() => assertValidReviewRating(Number.NaN)).toThrow(
      "A nota da avaliacao e invalida.",
    );
  });

  it("presente precisa ser inteiro entre 1 e 5", () => {
    expect(() => assertValidReviewRating(0)).toThrow(
      "A nota da avaliacao precisa ser um numero inteiro entre 1 e 5.",
    );
    expect(() => assertValidReviewRating(6)).toThrow(
      "A nota da avaliacao precisa ser um numero inteiro entre 1 e 5.",
    );
    expect(() => assertValidReviewRating(-1)).toThrow();
    expect(() => assertValidReviewRating(3.5)).toThrow();
    expect(() => assertValidReviewRating(1)).not.toThrow();
    expect(() => assertValidReviewRating(3)).not.toThrow();
    expect(() => assertValidReviewRating(5)).not.toThrow();
  });
});

describe("reviewRatingComment onda29 — portao do comentario", () => {
  it("ausencia e branco sao legitimos (a RPC os converte em NULL)", () => {
    expect(() => assertValidReviewComment(undefined)).not.toThrow();
    expect(() => assertValidReviewComment(null)).not.toThrow();
    expect(() => assertValidReviewComment("")).not.toThrow();
    expect(() => assertValidReviewComment("   ")).not.toThrow();
  });

  it("tipo errado e invalido e o teto e 1000 apos o trim", () => {
    expect(() =>
      assertValidReviewComment(123 as unknown as string),
    ).toThrow("O comentario da avaliacao e invalido.");
    expect(() =>
      assertValidReviewComment("a".repeat(1000)),
    ).not.toThrow();
    expect(() =>
      assertValidReviewComment(`  ${"a".repeat(1000)}  `),
    ).not.toThrow();
    expect(() => assertValidReviewComment("a".repeat(1001))).toThrow(
      "O comentario da avaliacao precisa ter no maximo 1000 caracteres.",
    );
  });
});

describe("reviewRatingComment onda29 — leitura fail-closed", () => {
  it("sanitize faz trim, branco/tipo errado viram ausencia e gigante corta no teto", () => {
    expect(sanitizeReviewComment("  texto valido  ")).toBe("texto valido");
    expect(sanitizeReviewComment("   ")).toBeNull();
    expect(sanitizeReviewComment("")).toBeNull();
    expect(sanitizeReviewComment(null)).toBeNull();
    expect(sanitizeReviewComment(undefined)).toBeNull();
    expect(sanitizeReviewComment(123)).toBeNull();
    expect(sanitizeReviewComment("a".repeat(1500))).toHaveLength(1000);
  });
});

describe("reviewRatingComment onda29 — fiacao no servico", () => {
  it("upsertReview julga nota e comentario antes da RPC e manda o comentario saneado", () => {
    const ratingAssertIdx = mutationsSource.indexOf(
      "assertValidReviewRating(data.rating)",
    );
    const commentAssertIdx = mutationsSource.indexOf(
      "assertValidReviewComment(data.comment)",
    );
    const rpcIdx = mutationsSource.indexOf('"upsert_profile_review"');
    expect(ratingAssertIdx).toBeGreaterThanOrEqual(0);
    expect(commentAssertIdx).toBeGreaterThanOrEqual(0);
    expect(ratingAssertIdx).toBeLessThan(rpcIdx);
    expect(commentAssertIdx).toBeLessThan(rpcIdx);
    expect(mutationsSource).toContain(
      "p_comment: sanitizeReviewComment(data.comment) ?? undefined",
    );
    expect(mutationsSource).not.toContain("data.comment?.trim() || undefined");
  });

  it("leitura saneia o comentario no mapper unico", () => {
    expect(reviewRowSource).toContain(
      "comment: sanitizeReviewComment(row.comment)",
    );
    expect(reviewRowSource).not.toContain("comment: row.comment,");
  });
});
