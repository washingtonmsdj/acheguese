import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listFactors: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
  challenge: vi.fn(),
  verify: vi.fn(),
  checkMfaRequired: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    auth: {
      mfa: {
        listFactors: mocks.listFactors,
        enroll: mocks.enroll,
        unenroll: mocks.unenroll,
        challenge: mocks.challenge,
        verify: mocks.verify,
      },
    },
    from: vi.fn(),
  },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn() },
}));

vi.mock("@/core/session/services/SessionRpcService", () => ({
  SessionRpcService: { checkMfaRequired: mocks.checkMfaRequired },
}));

import { mfaService } from "./MFAService";

describe("MFAService error/proof boundary (onda 299A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkMfaRequired.mockResolvedValue(false);
  });

  it("enroll: falha da autoridade sobe como erro, nao vira null generico", async () => {
    const failure = new Error("list factors unavailable");
    mocks.listFactors.mockResolvedValue({ data: null, error: failure });

    await expect(mfaService.enrollMFA()).rejects.toBe(failure);
    expect(mocks.enroll).not.toHaveBeenCalled();
  });

  it("enroll: fator verificado existente sobe como erro distinguivel", async () => {
    mocks.listFactors.mockResolvedValue({
      data: { totp: [{ id: "f1", status: "verified" }] },
      error: null,
    });

    await expect(mfaService.enrollMFA()).rejects.toThrow(/verified/i);
    expect(mocks.enroll).not.toHaveBeenCalled();
  });

  it("verify: erro do provedor sobe, nao vira 'codigo invalido' (false)", async () => {
    const failure = new Error("network down");
    mocks.challenge.mockResolvedValue({ data: null, error: failure });

    await expect(mfaService.verifyAndEnableMFA("f1", "123456")).rejects.toBe(
      failure,
    );
  });

  it("verify: sem erro mas sem prova de sessao nao e sucesso", async () => {
    mocks.challenge.mockResolvedValue({ data: { id: "c1" }, error: null });
    mocks.verify.mockResolvedValue({ data: null, error: null });

    await expect(
      mfaService.verifyAndEnableMFA("f1", "123456"),
    ).rejects.toThrow(/proof|prova|session|sessao/i);
  });

  it("verify: com prova de sessao resolve sucesso", async () => {
    mocks.challenge.mockResolvedValue({ data: { id: "c1" }, error: null });
    mocks.verify.mockResolvedValue({
      data: { access_token: "tok", user: { id: "u1" } },
      error: null,
    });

    await expect(mfaService.verifyAndEnableMFA("f1", "123456")).resolves.toBe(
      true,
    );
  });

  it("disable: erro sobe e id divergente nao e sucesso", async () => {
    const failure = new Error("unenroll unavailable");
    mocks.unenroll.mockResolvedValueOnce({ data: null, error: failure });
    await expect(mfaService.disableMFA("f1")).rejects.toBe(failure);

    mocks.unenroll.mockResolvedValueOnce({
      data: { id: "outro-fator" },
      error: null,
    });
    await expect(mfaService.disableMFA("f1")).rejects.toThrow(
      /proof|prova|factor|fator/i,
    );
  });

  it("disable: id confirmado resolve sucesso", async () => {
    mocks.unenroll.mockResolvedValue({ data: { id: "f1" }, error: null });
    await expect(mfaService.disableMFA("f1")).resolves.toBe(true);
  });
});
