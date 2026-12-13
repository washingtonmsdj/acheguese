import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getAuthErrorMessage,
  isAuthRateLimitError,
  isAuthServiceUnavailableError,
} from "@/core/auth/utils/authMessages";
import {
  getErrorDetails,
  isRateLimitError,
  isServiceUnavailableError,
} from "@/shared/utils/friendlyError";

/**
 * Trava da onda erros-5: authMessages converge no núcleo friendlyError.
 * Extração de detalhes, rate limit e serviço indisponível têm uma
 * implementação só; auth mantém apenas as mensagens específicas e
 * erro inglês desconhecido do provedor nunca chega cru à tela.
 */
describe("convergência onda5 — authMessages sobre o núcleo friendlyError", () => {
  it("authMessages não duplica extração de detalhes nem regex de rede/limite", () => {
    const source = readFileSync("src/core/auth/utils/authMessages.ts", "utf8");
    expect(source).toContain('from "@/shared/utils/friendlyError"');
    expect(source).not.toContain("statusCode");
    expect(source).not.toMatch(/function\s+getAuthErrorDetails/);
    expect(source).not.toMatch(/too many requests|failed to fetch/i);
    expect(source).not.toMatch(/return errorMessage/);
  });

  it("predicados de auth delegam ao núcleo", () => {
    expect(isAuthRateLimitError({ status: 429 })).toBe(true);
    expect(isAuthRateLimitError({ code: "over_email_send_rate_limit" })).toBe(true);
    expect(isAuthRateLimitError({ message: "invalid login credentials" })).toBe(false);
    expect(isRateLimitError({ message: "Too many requests" })).toBe(true);

    expect(isAuthServiceUnavailableError({ status: 503 })).toBe(true);
    expect(isAuthServiceUnavailableError(new Error("Failed to fetch"))).toBe(true);
    expect(isAuthServiceUnavailableError({ status: 400, message: "bad request" })).toBe(false);
    expect(isServiceUnavailableError({ status: 408 })).toBe(true);
  });

  it("núcleo extrai message/code/status uma vez só", () => {
    expect(getErrorDetails({ message: "x", code: "c", statusCode: 429 })).toEqual({
      message: "x",
      code: "c",
      status: 429,
      details: "",
      hint: "",
    });
    expect(getErrorDetails("erro solto")).toEqual({
      message: "erro solto",
      code: "",
      status: null,
      details: "",
      hint: "",
    });
    expect(getErrorDetails(null)).toEqual({
      message: "",
      code: "",
      status: null,
      details: "",
      hint: "",
    });
  });

  it("mensagens específicas de auth preservadas", () => {
    expect(getAuthErrorMessage({ message: "invalid login credentials" })).toBe(
      "E-mail, usuário ou senha incorretos.",
    );
    expect(getAuthErrorMessage({ message: "email not confirmed" })).toContain(
      "Confirme seu e-mail",
    );
    expect(getAuthErrorMessage({ status: 504, message: "{}" })).toContain(
      "serviço de acesso está temporariamente indisponível",
    );
    expect(getAuthErrorMessage({ message: "user already registered" })).toContain(
      "já está cadastrado",
    );
  });

  it("inglês desconhecido do provedor cai no fallback, PT-BR preservado", () => {
    expect(
      getAuthErrorMessage(
        { message: "Password should contain at least one character of each" },
        "Não foi possível alterar a senha.",
      ),
    ).toBe("Não foi possível alterar a senha.");
    expect(
      getAuthErrorMessage({ message: "Signups not allowed for this instance" }, "Falha ao cadastrar."),
    ).toBe("Falha ao cadastrar.");
    expect(getAuthErrorMessage({ message: "Erro inesperado do provedor" })).toBe(
      "Erro inesperado do provedor",
    );
    expect(getAuthErrorMessage(null, "Falha genérica")).toBe("Falha genérica");
    expect(getAuthErrorMessage("erro solto", "Falha genérica")).toBe("Falha genérica");
  });
});
