import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  assertValidClassifiedCommentText,
  sanitizeClassifiedCommentText,
  CLASSIFIED_COMMENT_TEXT_MAX_LENGTH,
  CLASSIFIED_COMMENT_TEXT_MIN_LENGTH,
} from "../ClassifiedCommentService";

/**
 * Onda 28 — texto do comentario de classificado com portao no app
 * (a mesma auditoria das ondas 25–27, agora na ultima superficie
 * de texto livre do modulo sem portao no servico).
 * O ClassifiedCommentService.create so fazia trim no content:
 * texto de 1 caractere, vazio apos o trim ou gigante passava pelo
 * app e so morria na CHECK da tabela, com o erro cru do banco
 * (23514) vazando pro autor; a leitura devolvia as linhas com
 * cast cru, sem sanear o content. A tela limita o maximo no
 * textarea (maxLength=1000), mas nao o minimo de 2 — e o servico
 * e o portao compartilhado de qualquer chamador.
 * O contrato existe no banco desde a criacao da tabela em
 * 20260506113000: content TEXT NOT NULL com CHECK inline
 * `char_length(trim(content)) BETWEEN 2 AND 1000` — CHECK inline
 * de CREATE TABLE vale desde o nascimento, sem ciclo
 * NOT VALID/VALIDATE pendente. Diferente das denuncias das ondas
 * 25–27, aqui o texto e obrigatorio: ausencia NAO e legitima.
 * Nenhum numero novo: 2/1000 sao a CHECK da propria tabela.
 */

const createMigration = readFileSync(
  "supabase/migrations/20260506113000_create_classified_comments.sql",
  "utf8",
);
const serviceSource = readFileSync(
  "src/core/classifieds/services/ClassifiedCommentService.ts",
  "utf8",
);

describe("classifiedCommentText onda28 — contrato e o do proprio banco", () => {
  it("limites 2/1000 travados contra a CHECK inline da criacao da tabela", () => {
    expect(CLASSIFIED_COMMENT_TEXT_MIN_LENGTH).toBe(2);
    expect(CLASSIFIED_COMMENT_TEXT_MAX_LENGTH).toBe(1000);
    expect(createMigration).toContain(
      "content TEXT NOT NULL CHECK (char_length(trim(content)) BETWEEN 2 AND 1000)",
    );
  });

  it("a CHECK nasceu inline no CREATE TABLE (sem ciclo VALIDATE pendente)", () => {
    const createTableIdx = createMigration.indexOf(
      "CREATE TABLE IF NOT EXISTS classified_comments",
    );
    const checkIdx = createMigration.indexOf(
      "char_length(trim(content)) BETWEEN 2 AND 1000",
    );
    expect(createTableIdx).toBeGreaterThanOrEqual(0);
    expect(checkIdx).toBeGreaterThan(createTableIdx);
    expect(createMigration).not.toContain("NOT VALID");
  });
});

describe("classifiedCommentText onda28 — portao de escrita", () => {
  it("ausencia e tipo errado sao invalidos (o texto e obrigatorio)", () => {
    expect(() => assertValidClassifiedCommentText(undefined)).toThrow(
      "O comentario e invalido.",
    );
    expect(() => assertValidClassifiedCommentText(null)).toThrow(
      "O comentario e invalido.",
    );
    expect(() =>
      assertValidClassifiedCommentText(123 as unknown as string),
    ).toThrow("O comentario e invalido.");
  });

  it("presente precisa de 2 a 1000 caracteres apos o trim", () => {
    expect(() => assertValidClassifiedCommentText("")).toThrow(
      "O comentario precisa ter entre 2 e 1000 caracteres.",
    );
    expect(() => assertValidClassifiedCommentText("   ")).toThrow(
      "O comentario precisa ter entre 2 e 1000 caracteres.",
    );
    expect(() => assertValidClassifiedCommentText("a")).toThrow(
      "O comentario precisa ter entre 2 e 1000 caracteres.",
    );
    expect(() => assertValidClassifiedCommentText("  a  ")).toThrow();
    expect(() => assertValidClassifiedCommentText("ab")).not.toThrow();
    expect(() =>
      assertValidClassifiedCommentText("  texto valido  "),
    ).not.toThrow();
    expect(() =>
      assertValidClassifiedCommentText("a".repeat(1000)),
    ).not.toThrow();
    expect(() => assertValidClassifiedCommentText("a".repeat(1001))).toThrow(
      "O comentario precisa ter entre 2 e 1000 caracteres.",
    );
  });
});

describe("classifiedCommentText onda28 — leitura fail-closed", () => {
  it("sanitize faz trim, branco/tipo errado viram ausencia e gigante corta no teto", () => {
    expect(sanitizeClassifiedCommentText("  texto valido  ")).toBe(
      "texto valido",
    );
    expect(sanitizeClassifiedCommentText("   ")).toBeNull();
    expect(sanitizeClassifiedCommentText("")).toBeNull();
    expect(sanitizeClassifiedCommentText(null)).toBeNull();
    expect(sanitizeClassifiedCommentText(undefined)).toBeNull();
    expect(sanitizeClassifiedCommentText(123)).toBeNull();
    expect(sanitizeClassifiedCommentText("a".repeat(1500))).toHaveLength(1000);
  });
});

describe("classifiedCommentText onda28 — fiacao no servico", () => {
  it("create julga o texto antes do insert e grava o texto saneado", () => {
    const assertIdx = serviceSource.indexOf(
      "assertValidClassifiedCommentText(input.content)",
    );
    const insertIdx = serviceSource.indexOf(".insert({");
    expect(assertIdx).toBeGreaterThanOrEqual(0);
    expect(assertIdx).toBeLessThan(insertIdx);
    expect(serviceSource).toContain(
      "const content = sanitizeClassifiedCommentText(input.content) as string;",
    );
  });

  it("leitura passa pelo mapper fail-closed nas duas saidas", () => {
    expect(serviceSource).toContain(".map(mapClassifiedComment)");
    expect(serviceSource).toContain(
      "return mapClassifiedComment(data as ClassifiedComment) as ClassifiedComment;",
    );
    expect(serviceSource).not.toContain(
      "return (data ?? []) as ClassifiedComment[];",
    );
    expect(serviceSource).not.toContain("return data as ClassifiedComment;");
  });
});
