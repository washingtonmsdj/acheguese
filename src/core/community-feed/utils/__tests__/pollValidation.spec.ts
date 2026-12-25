import { describe, expect, it } from "vitest";

import {
  normalizePollOptions,
  validatePollDraft,
} from "../pollValidation";

const validQuestion = "Qual praça devemos revitalizar primeiro?";

describe("validatePollDraft", () => {
  it("aceita enquete dentro do contrato do servidor", () => {
    expect(validatePollDraft(validQuestion, ["Praça A", "Praça B"])).toBeNull();
    expect(
      validatePollDraft(`  ${validQuestion}  `, [" Sim ", "", "Não"]),
    ).toBeNull();
  });

  it("recusa pergunta de 8–9 caracteres: ela vira o conteúdo do post (mínimo 10)", () => {
    expect(validatePollDraft("Você vem?", ["Sim", "Não"])).toMatch(
      /pelo menos 10/,
    );
    expect(validatePollDraft("123456789", ["Sim", "Não"])).toMatch(
      /pelo menos 10/,
    );
    expect(validatePollDraft("1234567890", ["Sim", "Não"])).toBeNull();
  });

  it("recusa pergunta acima de 500 caracteres", () => {
    expect(validatePollDraft("a".repeat(501), ["Sim", "Não"])).toMatch(
      /no máximo 500/,
    );
    expect(validatePollDraft("a".repeat(500), ["Sim", "Não"])).toBeNull();
  });

  it("recusa menos de 2 ou mais de 6 opções preenchidas", () => {
    expect(validatePollDraft(validQuestion, ["Sim", "  "])).toMatch(
      /pelo menos 2 opções/,
    );
    expect(
      validatePollDraft(validQuestion, ["1", "2", "3", "4", "5", "6", "7"]),
    ).toMatch(/no máximo 6 opções/);
  });

  it("recusa opção acima de 200 caracteres", () => {
    expect(
      validatePollDraft(validQuestion, ["a".repeat(201), "Não"]),
    ).toMatch(/no máximo 200/);
    expect(
      validatePollDraft(validQuestion, ["a".repeat(200), "Não"]),
    ).toBeNull();
  });

  it("recusa opções duplicadas ignorando caixa e espaços das pontas", () => {
    expect(validatePollDraft(validQuestion, ["Sim", " sim "])).toMatch(
      /não podem se repetir/,
    );
    expect(validatePollDraft(validQuestion, ["SIM", "Sim"])).toMatch(
      /não podem se repetir/,
    );
  });
});

describe("normalizePollOptions", () => {
  it("apara e descarta vazias, como o payload publicado", () => {
    expect(normalizePollOptions([" Sim ", "", "  ", "Não"])).toEqual([
      "Sim",
      "Não",
    ]);
  });
});
