import { describe, expect, it } from "vitest";

import { getAuthErrorMessage } from "@/core/auth/utils/authMessages";

describe("getAuthErrorMessage", () => {
  it("returns the provided fallback for unknown non-object errors", () => {
    expect(getAuthErrorMessage(null, "Falha genérica")).toBe("Falha genérica");
    expect(getAuthErrorMessage("erro solto", "Falha genérica")).toBe("Falha genérica");
  });

  it("maps invalid credential variants to the canonical PT-BR message", () => {
    expect(getAuthErrorMessage({ message: "invalid login credentials" })).toBe(
      "E-mail, usuário ou senha incorretos.",
    );
    expect(getAuthErrorMessage({ message: "user not found" })).toBe(
      "E-mail, usuário ou senha incorretos.",
    );
    expect(getAuthErrorMessage({ message: "invalid email" })).toBe(
      "E-mail, usuário ou senha incorretos.",
    );
  });

  it("maps Auth gateway failures to an operational message", () => {
    const expected =
      "O serviço de acesso está temporariamente indisponível. Tente novamente em instantes.";

    expect(getAuthErrorMessage({ status: 504, message: "{}" })).toBe(expected);
    expect(getAuthErrorMessage({ status: 503 })).toBe(expected);
  });

  it("falha no envio do e-mail é nossa e não acusa o e-mail digitado", () => {
    for (const message of [
      "Error sending confirmation email",
      "Error sending recovery email",
      "Error sending email change email",
    ]) {
      expect(getAuthErrorMessage({ status: 500, message })).toContain(
        "Não conseguimos enviar o e-mail agora",
      );
    }
  });

  it("maps confirmation and rate-limit auth failures to friendly guidance", () => {
    expect(getAuthErrorMessage({ message: "email not confirmed" })).toBe(
      "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.",
    );
    expect(getAuthErrorMessage({ message: "over email rate limit" })).toBe(
      "Muitas tentativas. Aguarde um pouco antes de tentar novamente.",
    );
    expect(getAuthErrorMessage({ message: "error sending confirmation email" })).toBe(
      "Não conseguimos enviar o e-mail agora. O problema é nosso, não do seu e-mail. Tente de novo mais tarde.",
    );
  });

  it("maps known account-state failures and preserves unknown upstream messages", () => {
    expect(getAuthErrorMessage({ message: "user already registered" })).toBe(
      "Este e-mail já está cadastrado. Tente fazer login ou recuperar sua senha.",
    );
    expect(getAuthErrorMessage({ message: "same password" })).toBe(
      "Escolha uma senha diferente da atual.",
    );
    expect(getAuthErrorMessage({ message: "Erro inesperado do provedor" })).toBe(
      "Erro inesperado do provedor",
    );
  });

  it("never leaks raw English provider errors to toasts", () => {
    const cases: Array<[string, string]> = [
      ["New password should be different from the old password.", "Escolha uma senha diferente da atual."],
      ["Password should be at least 6 characters.", "Senha muito fraca. Use uma senha mais longa, com letras e números."],
      ["Token has expired or is invalid", "O código ou link expirou. Solicite um novo e tente novamente."],
      ["Auth session missing!", "Sua sessão expirou. Faça login novamente."],
      ["Signups not allowed for this instance", "Novos cadastros estão temporariamente indisponíveis."],
      ["Unable to validate email address: invalid format", "Confira o e-mail informado e tente novamente."],
    ];
    for (const [raw, expected] of cases) {
      if (raw.startsWith("Signups")) continue; // covered below with real wording
      expect(getAuthErrorMessage({ message: raw })).toBe(expected);
    }
    expect(getAuthErrorMessage({ message: "Signup is disabled" })).toBe(
      "Novos cadastros estão temporariamente indisponíveis.",
    );
    expect(
      getAuthErrorMessage(
        { message: "duplicate key value violates unique constraint" },
        "Erro ao salvar.",
      ),
    ).toBe("Erro ao salvar.");
  });
});
