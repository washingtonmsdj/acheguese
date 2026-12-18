import { describe, expect, it } from "vitest";
import {
  ISSUE_SUPPORT_ERROR_MESSAGES,
  issueSupportErrorMessage,
} from "./issueSupportErrors";

describe("issueSupportErrorMessage (onda 315B)", () => {
  it("mapeia a recusa de residência verificada da RPC", () => {
    expect(
      issueSupportErrorMessage(new Error("verified_residence_required")),
    ).toBe(ISSUE_SUPPORT_ERROR_MESSAGES.verified_residence_required);
  });

  it("mapeia rate-limit e too-fast mesmo com prefixo do PostgREST", () => {
    expect(
      issueSupportErrorMessage({
        message: "P0001: community_issue_support_rate_limit_exceeded",
      }),
    ).toBe(
      ISSUE_SUPPORT_ERROR_MESSAGES.community_issue_support_rate_limit_exceeded,
    );
    expect(
      issueSupportErrorMessage(new Error("community_issue_support_too_fast")),
    ).toBe(ISSUE_SUPPORT_ERROR_MESSAGES.community_issue_support_too_fast);
  });

  it("erro desconhecido ou vazio nunca vira silêncio nem sucesso", () => {
    for (const error of [new Error("boom"), null, undefined, {}]) {
      const message = issueSupportErrorMessage(error);
      expect(message.length).toBeGreaterThan(0);
      expect(message).toContain("Não foi possível registrar seu apoio");
    }
  });
});
