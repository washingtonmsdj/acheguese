import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAAL, listFactors, challenge, verify } = vi.hoisted(() => ({
  getAAL: vi.fn(),
  listFactors: vi.fn(),
  challenge: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: getAAL,
        listFactors,
        challenge,
        verify,
      },
    },
    from: vi.fn(),
  },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn() },
}));

vi.mock("@/core/session/services/SessionRpcService", () => ({
  SessionRpcService: { checkMfaRequired: vi.fn() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn() },
}));

import { mfaService } from "./MFAService";

const verifiedTotp = [{ id: "factor-1", status: "verified", factor_type: "totp" }];

describe("MFAService login challenge (AAL gate)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires the challenge for an AAL1 session with a verified factor", async () => {
    getAAL.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal2" },
      error: null,
    });
    listFactors.mockResolvedValue({
      data: { totp: verifiedTotp, all: verifiedTotp },
      error: null,
    });

    await expect(mfaService.getMFAChallengeRequirement()).resolves.toEqual({
      required: true,
      factorId: "factor-1",
    });
  });

  it("does not challenge an AAL2 session or a session without MFA", async () => {
    getAAL.mockResolvedValue({
      data: { currentLevel: "aal2", nextLevel: "aal2" },
      error: null,
    });
    await expect(mfaService.getMFAChallengeRequirement()).resolves.toEqual({
      required: false,
      factorId: null,
    });

    getAAL.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal1" },
      error: null,
    });
    await expect(mfaService.getMFAChallengeRequirement()).resolves.toEqual({
      required: false,
      factorId: null,
    });
    expect(listFactors).not.toHaveBeenCalled();
  });

  it("fails closed when the assurance level cannot be read", async () => {
    getAAL.mockResolvedValue({
      data: null,
      error: new Error("auth unavailable"),
    });

    await expect(mfaService.getMFAChallengeRequirement()).rejects.toThrow(
      "auth unavailable",
    );
  });

  it("fails closed when AAL promises AAL2 but no verified factor is listed", async () => {
    getAAL.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal2" },
      error: null,
    });
    listFactors.mockResolvedValue({
      data: { totp: [{ id: "factor-x", status: "unverified" }], all: [] },
      error: null,
    });

    await expect(mfaService.getMFAChallengeRequirement()).rejects.toThrow(
      /nenhum fator TOTP verificado/,
    );
  });

  it("verifies the code and only resolves after the session reaches AAL2", async () => {
    challenge.mockResolvedValue({ data: { id: "challenge-1" }, error: null });
    verify.mockResolvedValue({ data: {}, error: null });
    getAAL.mockResolvedValue({
      data: { currentLevel: "aal2", nextLevel: "aal2" },
      error: null,
    });

    await expect(
      mfaService.verifyMFAChallenge("factor-1", "123 456"),
    ).resolves.toBeUndefined();
    expect(challenge).toHaveBeenCalledWith({ factorId: "factor-1" });
    expect(verify).toHaveBeenCalledWith({
      factorId: "factor-1",
      challengeId: "challenge-1",
      code: "123456",
    });
  });

  it("rejects an invalid code without elevating the session", async () => {
    challenge.mockResolvedValue({ data: { id: "challenge-1" }, error: null });
    verify.mockResolvedValue({
      data: null,
      error: new Error("Invalid TOTP code entered"),
    });

    await expect(
      mfaService.verifyMFAChallenge("factor-1", "000000"),
    ).rejects.toThrow(/Invalid TOTP/);
    expect(getAAL).not.toHaveBeenCalled();
  });

  it("rejects when verification succeeds but the session stays AAL1", async () => {
    challenge.mockResolvedValue({ data: { id: "challenge-1" }, error: null });
    verify.mockResolvedValue({ data: {}, error: null });
    getAAL.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal2" },
      error: null,
    });

    await expect(
      mfaService.verifyMFAChallenge("factor-1", "123456"),
    ).rejects.toThrow(/não foi elevada/);
  });

  it("rejects malformed codes before calling the authority", async () => {
    await expect(
      mfaService.verifyMFAChallenge("factor-1", "123"),
    ).rejects.toThrow(/6 dígitos/);
    expect(challenge).not.toHaveBeenCalled();
  });
});
