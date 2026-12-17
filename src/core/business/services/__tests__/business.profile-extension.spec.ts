import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateBusinessRpc: vi.fn(),
  getBusinessOperation: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({ maybeSingle: mocks.maybeSingle })),
      })),
    })),
  },
}));

vi.mock("@/core/profiles/services/ProfileRpcService", () => ({
  ProfileRpcService: {
    updateBusiness: mocks.updateBusinessRpc,
    getBusinessOperation: mocks.getBusinessOperation,
  },
}));

import { updateBusinessProfileExtension } from "../business.profile-extension";
import { BusinessBrokerOutcomeUnknownError } from "../BusinessBrokerOutcomeUnknownError";

const record = {
  profile_id: "profile-1",
  legal_name: "Empresa LTDA",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("business profile extension via broker (onda 17)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.maybeSingle.mockResolvedValue({ data: record, error: null });
    mocks.updateBusinessRpc.mockResolvedValue({
      success: true,
      data: { profile_id: "profile-1", business_data_id: "biz-1" },
    });
  });

  it("manda patch allowlist ao profile-rpc e descarta round-trip server-owned/horarios", async () => {
    const result = await updateBusinessProfileExtension("profile-1", {
      legal_name: "Empresa LTDA",
      cnpj: null,
      business_city: "Salvador",
      business_zip: "40123-456",
      // Round-trip do editor: nao sao gravaveis aqui.
      ...({
        profile_id: "outro",
        tax_id: "123",
        business_hours: { segunda: { open: "08:00", close: "18:00" } },
        created_at: "x",
        updated_at: "y",
      } as Record<string, unknown>),
    });

    expect(result).toEqual(record);
    expect(mocks.updateBusinessRpc).toHaveBeenCalledTimes(1);
    const [profileId, params] = mocks.updateBusinessRpc.mock.calls[0];
    expect(profileId).toBe("profile-1");
    expect(params.operationId).toEqual(expect.any(String));
    expect(params.businessPatch).toEqual({
      legal_name: "Empresa LTDA",
      cnpj: null,
      business_city: "Salvador",
      business_zip: "40123-456",
    });
    expect(params.addressPatch).toBeNull();
    expect(params.contactChannels).toBeNull();
    expect(params.businessHours).toBeNull();
  });

  it("campo desconhecido falha alto sem chamar o broker", async () => {
    await expect(
      updateBusinessProfileExtension("profile-1", {
        ...({ status: "active" } as Record<string, unknown>),
      }),
    ).rejects.toThrow(/Unsupported business profile extension field: status/);
    expect(mocks.updateBusinessRpc).not.toHaveBeenCalled();
  });

  it("patch vazio e no-op de leitura, sem dispatch", async () => {
    await expect(
      updateBusinessProfileExtension("profile-1", {}),
    ).resolves.toEqual(record);
    expect(mocks.updateBusinessRpc).not.toHaveBeenCalled();
  });

  it("rejeicao do broker vira erro, sem sucesso falso", async () => {
    mocks.updateBusinessRpc.mockResolvedValue({
      success: false,
      error: "Business location is required",
    });
    await expect(
      updateBusinessProfileExtension("profile-1", { legal_name: "X" }),
    ).rejects.toThrow("Business location is required");
  });

  it("resposta perdida reconcilia pelo operationId", async () => {
    mocks.updateBusinessRpc.mockRejectedValue(new Error("network"));
    mocks.getBusinessOperation.mockResolvedValue({
      found: true,
      status: "committed",
      result: {
        success: true,
        data: { profile_id: "profile-1", business_data_id: "biz-1" },
      },
    });
    await expect(
      updateBusinessProfileExtension("profile-1", { legal_name: "X" }),
    ).resolves.toEqual(record);
  });

  it("sem reconciliacao, desfecho desconhecido nao finge sucesso", async () => {
    vi.useFakeTimers();
    try {
      mocks.updateBusinessRpc.mockRejectedValue(new Error("network"));
      mocks.getBusinessOperation.mockResolvedValue({ found: false });
      const promise = updateBusinessProfileExtension("profile-1", {
        legal_name: "X",
      });
      const assertion = expect(promise).rejects.toBeInstanceOf(
        BusinessBrokerOutcomeUnknownError,
      );
      await vi.runAllTimersAsync();
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});
