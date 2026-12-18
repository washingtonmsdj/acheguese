import { describe, expect, it } from "vitest";

import { decideEmailConfirmationReturn } from "@/core/auth/utils/authCallback";

const base = {
  hasConfirmationMarker: true,
  callbackFailed: false,
  exchangePending: false,
  sessionLoading: false,
  user: null,
};

describe("decideEmailConfirmationReturn (onda 302A)", () => {
  it("sessão presente mas e-mail NÃO confirmado nunca é sucesso de confirmação", () => {
    expect(
      decideEmailConfirmationReturn({
        ...base,
        user: { emailConfirmed: false },
      }),
    ).toBe("unconfirmed-session");
  });

  it("só afirma confirmação com emailConfirmed provado na sessão", () => {
    expect(
      decideEmailConfirmationReturn({
        ...base,
        user: { emailConfirmed: true },
      }),
    ).toBe("confirmed");
  });

  it("troca pendente ou sessão carregando é progresso, mesmo com usuário antigo", () => {
    expect(
      decideEmailConfirmationReturn({
        ...base,
        exchangePending: true,
        user: { emailConfirmed: true },
      }),
    ).toBe("progress");
    expect(
      decideEmailConfirmationReturn({ ...base, sessionLoading: true }),
    ).toBe("progress");
    expect(decideEmailConfirmationReturn(base)).toBe("progress");
  });

  it("erro de callback vence qualquer sessão", () => {
    expect(
      decideEmailConfirmationReturn({
        ...base,
        callbackFailed: true,
        user: { emailConfirmed: true },
      }),
    ).toBe("failed");
  });

  it("sem marcador de confirmação não é retorno de confirmação", () => {
    expect(
      decideEmailConfirmationReturn({
        ...base,
        hasConfirmationMarker: false,
        user: { emailConfirmed: false },
      }),
    ).toBe("not-confirmation");
  });
});
