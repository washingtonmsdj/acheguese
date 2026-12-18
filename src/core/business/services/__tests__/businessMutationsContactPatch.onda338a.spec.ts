import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 338A — empresas2 (Central/gestor): update parcial não apaga contatos.
// EntityContactService NÃO é mockado: o buildPatch real decide por presença
// da chave, e é exatamente essa semântica que a mutação precisa preservar.
const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  updateBusinessRpc: vi.fn(),
  getBusinessById: vi.fn(),
  resolveAddress: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
}));

vi.mock("@/core/analytics/services/PublicViewTrackingService", () => ({
  PublicViewTrackingService: { track: vi.fn() },
}));

vi.mock("@/core/public-identity", () => ({
  PublicIdentityService: {
    checkAvailability: vi.fn(),
    canChangeIdentifier: vi.fn(),
  },
}));

vi.mock("@/core/address/services/AddressService", () => ({
  AddressService: class {
    getAddressById = vi.fn();
  },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { generateUniqueSlug: vi.fn() },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: mocks.getCurrentUser },
}));

vi.mock("@/core/profiles/services/ProfileRpcService", () => ({
  ProfileRpcService: {
    createBusiness: vi.fn(),
    updateBusiness: mocks.updateBusinessRpc,
    getBusinessOperation: vi.fn(),
    deactivateBusiness: vi.fn(),
  },
}));

vi.mock("../business.queries", () => ({
  getBusinessById: mocks.getBusinessById,
}));

vi.mock("../BusinessProvenanceService", () => ({
  BusinessProvenanceService: { recordCaptureSources: vi.fn() },
}));

vi.mock("../business.address-resolution", () => ({
  resolveBusinessAddressForPersistence: mocks.resolveAddress,
}));

import { updateBusiness } from "../business.mutations";

const PROFILE_ID = "profile-1";

function lastBrokerPayload() {
  const calls = mocks.updateBusinessRpc.mock.calls;
  expect(calls).toHaveLength(1);
  return calls[0][1] as {
    contactChannels: Array<Record<string, unknown>> | null;
  };
}

describe("updateBusiness contact patch (onda338a)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.getBusinessById.mockResolvedValue({
      id: PROFILE_ID,
      profile_id: PROFILE_ID,
      slug: "empresa-teste",
      is_verified: false,
      address_id: null,
    });
    mocks.resolveAddress.mockResolvedValue(null);
    mocks.updateBusinessRpc.mockResolvedValue({
      success: true,
      data: { profile_id: PROFILE_ID, business_data_id: "business-data-1" },
    });
  });

  it("salvar só horários não envia canais de contato (não apaga telefone/whatsapp/email)", async () => {
    await updateBusiness(PROFILE_ID, {
      horario_funcionamento: {
        segunda: { open: "08:00", close: "18:00", closed: false },
      },
    });

    expect(lastBrokerPayload().contactChannels).toBeNull();
  });

  it("apagar telefone explicitamente limpa só ele; canal ausente não é tocado", async () => {
    await updateBusiness(PROFILE_ID, {
      phone: "",
      email: "contato@empresa.test",
    });

    expect(lastBrokerPayload().contactChannels).toEqual([
      { channelType: "phone", value: null, visibility: "authenticated" },
      {
        channelType: "email",
        value: "contato@empresa.test",
        visibility: "authenticated",
      },
    ]);
  });

  it("atualizar só o whatsapp não limpa telefone nem email", async () => {
    await updateBusiness(PROFILE_ID, { whatsapp: "71999998888" });

    expect(lastBrokerPayload().contactChannels).toEqual([
      {
        channelType: "whatsapp",
        value: "(71) 99999-8888",
        visibility: "authenticated",
      },
    ]);
  });
});
