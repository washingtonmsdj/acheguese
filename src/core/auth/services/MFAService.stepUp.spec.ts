import { beforeEach, describe, expect, it, vi } from "vitest";

const listFactors = vi.fn();
const challenge = vi.fn();
const verify = vi.fn();
const getAuthenticatorAssuranceLevel = vi.fn();
const checkMfaRequired = vi.fn();

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    auth: {
      mfa: {
        listFactors: (...args: unknown[]) => listFactors(...args),
        challenge: (...args: unknown[]) => challenge(...args),
        verify: (...args: unknown[]) => verify(...args),
        getAuthenticatorAssuranceLevel: (...args: unknown[]) =>
          getAuthenticatorAssuranceLevel(...args),
      },
    },
    from: vi.fn(),
  },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn() },
}));

vi.mock("@/core/session/services/SessionRpcService", () => ({
  SessionRpcService: {
    checkMfaRequired: (...args: unknown[]) => checkMfaRequired(...args),
  },
}));

import { mfaService } from "./MFAService";

describe("MFAService step-up (AAL1→AAL2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkMfaRequired.mockResolvedValue(false);
  });

  it("needsStepUp somente em AAL1 com nextLevel AAL2", async () => {
    getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal2" },
      error: null,
    });
    await expect(mfaService.getAssurance()).resolves.toEqual({
      currentLevel: "aal1",
      nextLevel: "aal2",
      needsStepUp: true,
    });

    getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2", nextLevel: "aal2" },
      error: null,
    });
    await expect(mfaService.getAssurance()).resolves.toMatchObject({
      needsStepUp: false,
    });

    getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal1" },
      error: null,
    });
    await expect(mfaService.getAssurance()).resolves.toMatchObject({
      needsStepUp: false,
    });
  });

  it("falha ao consultar assurance sobe como erro (fail-closed)", async () => {
    getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: null,
      error: new Error("auth unavailable"),
    });
    await expect(mfaService.getAssurance()).rejects.toThrow("auth unavailable");
  });

  it("verifyStepUp desafia o fator TOTP verificado e eleva a sessão", async () => {
    listFactors.mockResolvedValue({
      data: {
        totp: [
          { id: "factor-unverified", status: "unverified" },
          { id: "factor-verified", status: "verified" },
        ],
      },
      error: null,
    });
    challenge.mockResolvedValue({ data: { id: "challenge-1" }, error: null });
    verify.mockResolvedValue({ data: { access_token: "token", user: { id: "user-1" } }, error: null });

    await expect(mfaService.verifyStepUp("123456")).resolves.toBe(true);
    expect(challenge).toHaveBeenCalledWith({ factorId: "factor-verified" });
    expect(verify).toHaveBeenCalledWith({
      factorId: "factor-verified",
      challengeId: "challenge-1",
      code: "123456",
    });
  });

  it("código errado retorna false sem lançar (nova tentativa possível)", async () => {
    listFactors.mockResolvedValue({
      data: { totp: [{ id: "factor-verified", status: "verified" }] },
      error: null,
    });
    challenge.mockResolvedValue({ data: { id: "challenge-1" }, error: null });
    verify.mockResolvedValue({ data: null, error: new Error("invalid code") });

    await expect(mfaService.verifyStepUp("000000")).resolves.toBe(false);
  });

  it("erro ao listar fatores sobe como erro, nunca vira 'sem fator'", async () => {
    listFactors.mockResolvedValue({
      data: null,
      error: new Error("list unavailable"),
    });
    await expect(mfaService.verifyStepUp("123456")).rejects.toThrow(
      "list unavailable",
    );
    expect(challenge).not.toHaveBeenCalled();
  });

  it("sem fator verificado, verifyStepUp falha fechado", async () => {
    listFactors.mockResolvedValue({ data: { totp: [] }, error: null });
    await expect(mfaService.verifyStepUp("123456")).rejects.toThrow(
      "No verified TOTP factor",
    );
    expect(challenge).not.toHaveBeenCalled();
  });
});
