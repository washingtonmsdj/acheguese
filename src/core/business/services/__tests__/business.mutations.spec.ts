import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Business,
  CreateBusinessInput,
  UpdateBusinessInput,
} from "@/core/business/types";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  checkAvailability: vi.fn(),
  canChangeIdentifier: vi.fn(),
  generateUniqueSlug: vi.fn(),
  createAddress: vi.fn(),
  getAddressById: vi.fn(),
  updateAddress: vi.fn(),
  deleteAddress: vi.fn(),
  buildPatch: vi.fn(),
  createBusinessRpc: vi.fn(),
  updateBusinessRpc: vi.fn(),
  getBusinessOperation: vi.fn(),
  deactivateBusinessRpc: vi.fn(),
  getBusinessById: vi.fn(),
  resolveAddress: vi.fn(),
  recordCaptureSources: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
}));

vi.mock("@/core/analytics/services/PublicViewTrackingService", () => ({
  PublicViewTrackingService: { track: vi.fn() },
}));

vi.mock("@/core/public-identity", () => ({
  PublicIdentityService: {
    checkAvailability: mocks.checkAvailability,
    canChangeIdentifier: mocks.canChangeIdentifier,
  },
}));

vi.mock("@/core/address/services/AddressService", () => ({
  AddressService: class {
    createAddress = mocks.createAddress;
    getAddressById = mocks.getAddressById;
    updateAddress = mocks.updateAddress;
    deleteAddress = mocks.deleteAddress;
  },
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: {
    generateUniqueSlug: mocks.generateUniqueSlug,
  },
}));

vi.mock("@/core/contact", () => ({
  EntityContactService: {
    buildPatch: mocks.buildPatch,
  },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {
    getCurrentUser: mocks.getCurrentUser,
  },
}));

vi.mock("@/core/profiles/services/ProfileRpcService", () => ({
  ProfileRpcService: {
    createBusiness: mocks.createBusinessRpc,
    updateBusiness: mocks.updateBusinessRpc,
    getBusinessOperation: mocks.getBusinessOperation,
    deactivateBusiness: mocks.deactivateBusinessRpc,
  },
}));

vi.mock("../business.queries", () => ({
  getBusinessById: mocks.getBusinessById,
}));

vi.mock("../BusinessProvenanceService", () => ({
  BusinessProvenanceService: {
    recordCaptureSources: mocks.recordCaptureSources,
  },
}));

vi.mock("../business.address-resolution", () => ({
  resolveBusinessAddressForPersistence: mocks.resolveAddress,
}));

import {
  createBusiness,
  deleteBusiness,
  updateBusiness,
} from "../business.mutations";
import { BusinessBrokerOutcomeUnknownError } from "../BusinessBrokerOutcomeUnknownError";

const businessInput: CreateBusinessInput = {
  name: "Empresa Teste",
  description: "Descricao valida para o cadastro da empresa",
  category: "servicos",
  slug: "empresa-teste",
  location_id: "00000000-0000-4000-8000-000000000001",
  email: "contato@empresa.test",
  horario_funcionamento: {
    segunda: {
      open: "08:00",
      close: "18:00",
    },
  },
};

const currentBusiness = {
  id: "profile-1",
  business_data_id: "business-data-1",
  profile_id: "profile-1",
  name: "Empresa Teste",
  description: businessInput.description,
  category: "servicos",
  location_id: businessInput.location_id,
  address_id: null,
  slug: businessInput.slug,
  status: "active",
  is_verified: false,
} as Business;

describe("business lifecycle broker", () => {
  beforeEach(() => {
    // Reset queued one-off responses as well as call history between cases.
    // An unused post-commit read rejection must not leak into the next test.
    vi.resetAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    mocks.checkAvailability.mockResolvedValue({ status: "available" });
    mocks.canChangeIdentifier.mockResolvedValue({
      canChange: true,
      daysRemaining: 0,
    });
    mocks.generateUniqueSlug.mockResolvedValue("empresa-teste");
    mocks.buildPatch.mockImplementation(
      (input: { email?: string; phone?: string; whatsapp?: string }) =>
        input.email
          ? [
              {
                channelType: "email",
                value: input.email,
                visibility: "authenticated",
              },
            ]
          : [],
    );
    mocks.createBusinessRpc.mockResolvedValue({
      success: true,
      data: {
        profile_id: "profile-1",
        business_data_id: "business-data-1",
      },
    });
    mocks.updateBusinessRpc.mockResolvedValue({
      success: true,
      data: {
        profile_id: "profile-1",
        business_data_id: "business-data-1",
      },
    });
    mocks.getBusinessOperation.mockResolvedValue({ found: false });
    mocks.deactivateBusinessRpc.mockResolvedValue({
      success: true,
      data: {
        profile_id: "profile-1",
        business_data_id: "business-data-1",
        status: "deleted",
      },
    });
    mocks.getBusinessById.mockResolvedValue(currentBusiness);
    mocks.deleteAddress.mockResolvedValue(undefined);
    mocks.resolveAddress.mockImplementation(
      async (input: CreateBusinessInput | UpdateBusinessInput) =>
        input.address_street
          ? {
              locationId: input.location_id ?? businessInput.location_id,
              postalCode: input.postal_code ?? null,
              street: input.address_street,
              number: input.address_number ?? null,
              complement: input.address_complement ?? null,
              latitude: -12.982,
              longitude: -38.455,
              precision: "exact",
              geocodingSource: "nominatim_osm",
              geocodingConfidence: 0.9,
              geocodedAt: "2026-09-21T12:00:00.000Z",
            }
          : null,
    );
  });

  it("creates Profile, Business, stats, hours and contact through one broker command", async () => {
    const created = await createBusiness(businessInput);

    expect(mocks.createBusinessRpc).toHaveBeenCalledWith({
      operationId: expect.any(String),
      businessPatch: expect.objectContaining({
        business_name: "Empresa Teste",
        description: businessInput.description,
        category: "servicos",
        slug: "empresa-teste",
        location_id: businessInput.location_id,
        status: "active",
      }),
      addressPatch: null,
      contactChannels: [
        {
          channelType: "email",
          value: "contato@empresa.test",
          visibility: "authenticated",
        },
      ],
      businessHours: [
        {
          day_of_week: 1,
          opens_at: "08:00",
          closes_at: "18:00",
          is_closed: false,
        },
      ],
    });
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.getBusinessById).not.toHaveBeenCalled();
    expect(created).toEqual({
      profile_id: "profile-1",
      business_data_id: "business-data-1",
      provenance: { status: "sem-fonte", verdict: "sem-fonte", recorded: 0 },
    });
  });

  it("does not report a committed creation as failed when detail reads are unavailable", async () => {
    mocks.getBusinessById.mockRejectedValue(new Error("PostgREST unavailable"));

    await expect(createBusiness(businessInput)).resolves.toEqual({
      profile_id: "profile-1",
      business_data_id: "business-data-1",
      provenance: { status: "sem-fonte", verdict: "sem-fonte", recorded: 0 },
    });
    expect(mocks.createBusinessRpc).toHaveBeenCalledTimes(1);
    expect(mocks.getBusinessById).not.toHaveBeenCalled();
  });

  it("reconciles a committed create after its broker response is lost", async () => {
    mocks.createBusinessRpc.mockRejectedValue(new Error("Response lost after dispatch"));
    mocks.getBusinessOperation.mockResolvedValue({
      found: true,
      status: "committed",
      result: {
        success: true,
        data: {
          profile_id: "profile-1",
          business_data_id: "business-data-1",
        },
      },
    });

    await expect(
      createBusiness({
        ...businessInput,
        address_street: "Rua Ambigua",
        address_number: "11",
      }),
    ).resolves.toEqual({
      profile_id: "profile-1",
      business_data_id: "business-data-1",
      provenance: { status: "sem-fonte", verdict: "sem-fonte", recorded: 0 },
    });

    const operationId = mocks.createBusinessRpc.mock.calls[0]?.[0]?.operationId;
    expect(operationId).toEqual(expect.any(String));
    expect(mocks.getBusinessOperation).toHaveBeenCalledWith(operationId);
    expect(mocks.createBusinessRpc).toHaveBeenCalledWith(
      expect.objectContaining({
        operationId,
        addressPatch: expect.objectContaining({
          location_id: businessInput.location_id,
          street: "Rua Ambigua",
          number: "11",
        }),
      }),
    );
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("waits briefly for a late committed receipt without resending create", async () => {
    vi.useFakeTimers();
    try {
      mocks.createBusinessRpc.mockRejectedValue(
        new Error("Response lost while commit was finishing"),
      );
      mocks.getBusinessOperation
        .mockResolvedValueOnce({ found: true, status: "pending" })
        .mockResolvedValueOnce({ found: true, status: "pending" })
        .mockResolvedValueOnce({
          found: true,
          status: "committed",
          result: {
            success: true,
            data: {
              profile_id: "profile-1",
              business_data_id: "business-data-1",
            },
          },
        });

      const resultPromise = createBusiness(businessInput);
      await vi.runAllTimersAsync();

      await expect(resultPromise).resolves.toEqual({
        profile_id: "profile-1",
        business_data_id: "business-data-1",
        provenance: { status: "sem-fonte", verdict: "sem-fonte", recorded: 0 },
      });
      expect(mocks.createBusinessRpc).toHaveBeenCalledTimes(1);
      expect(mocks.getBusinessOperation).toHaveBeenCalledTimes(3);
      const operationId = mocks.createBusinessRpc.mock.calls[0]?.[0]?.operationId;
      expect(mocks.getBusinessOperation).toHaveBeenNthCalledWith(1, operationId);
      expect(mocks.getBusinessOperation).toHaveBeenNthCalledWith(2, operationId);
      expect(mocks.getBusinessOperation).toHaveBeenNthCalledWith(3, operationId);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the outcome unknown after the bounded receipt window is exhausted", async () => {
    vi.useFakeTimers();
    try {
      mocks.createBusinessRpc.mockRejectedValue(new Error("Response lost"));
      mocks.getBusinessOperation.mockResolvedValue({
        found: true,
        status: "pending",
      });

      const resultPromise = createBusiness(businessInput);
      const rejection = expect(resultPromise).rejects.toBeInstanceOf(
        BusinessBrokerOutcomeUnknownError,
      );
      await vi.runAllTimersAsync();

      await rejection;
      expect(mocks.createBusinessRpc).toHaveBeenCalledTimes(1);
      expect(mocks.getBusinessOperation).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not compensate a successful broker response missing its receipt", async () => {
    mocks.createAddress.mockResolvedValue({ id: "address-missing-receipt" });
    mocks.createBusinessRpc.mockResolvedValue({ success: true });

    await expect(
      createBusiness({ ...businessInput, address_street: "Rua Sem Recibo" }),
    ).rejects.toBeInstanceOf(BusinessBrokerOutcomeUnknownError);
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("does not infer rollback from a generic Edge error after dispatch", async () => {
    mocks.createAddress.mockResolvedValue({ id: "address-edge-uncertain" });
    // The Edge handler may fail after the RPC has committed, including in
    // its post-dispatch audit response. A generic error proves no rollback.
    mocks.createBusinessRpc.mockRejectedValue(new Error("Internal server error"));

    await expect(
      createBusiness({ ...businessInput, address_street: "Rua Edge Incerto" }),
    ).rejects.toBeInstanceOf(BusinessBrokerOutcomeUnknownError);
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("preserves ordinary validation failures before the command is sent", async () => {
    mocks.checkAvailability.mockRejectedValue(new Error("Slug lookup unavailable"));

    await expect(createBusiness(businessInput))
      .rejects.toThrow("Erro ao criar empresa: Slug lookup unavailable");

    expect(mocks.createBusinessRpc).not.toHaveBeenCalled();
    expect(mocks.createAddress).not.toHaveBeenCalled();
  });

  it("reports a dispatched create with no physical address as an unknown outcome", async () => {
    mocks.createBusinessRpc.mockRejectedValue(new Error("Edge returned 500"));

    await expect(createBusiness(businessInput))
      .rejects.toBeInstanceOf(BusinessBrokerOutcomeUnknownError);
    expect(mocks.createBusinessRpc).toHaveBeenCalledOnce();
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("sends the structured Address patch to the transactional broker on create", async () => {
    mocks.createBusinessRpc.mockResolvedValue({
      success: false,
      error: "business transaction rejected",
    });

    await expect(
      createBusiness({
        ...businessInput,
        address_street: "Rua Teste",
        address_number: "10",
        postal_code: "40000-000",
      }),
    ).rejects.toThrow(
      "Erro ao criar empresa: business transaction rejected",
    );

    expect(mocks.createBusinessRpc).toHaveBeenCalledWith(
      expect.objectContaining({
        operationId: expect.any(String),
        addressPatch: expect.objectContaining({
          location_id: businessInput.location_id,
          street: "Rua Teste",
          number: "10",
          latitude: -12.982,
          longitude: -38.455,
          precision: "exact",
          geocoding_source: "nominatim_osm",
          geocoding_confidence: 0.9,
        }),
      }),
    );
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("does not persist a physical Address until canonical resolution succeeds", async () => {
    mocks.resolveAddress.mockRejectedValue(
      new Error(
        "Nao foi possivel localizar o endereco com precisao de rua dentro do territorio selecionado.",
      ),
    );

    await expect(
      createBusiness({
        ...businessInput,
        address_street: "Rua inexistente",
        address_number: "9999",
        postal_code: "40000-000",
      }),
    ).rejects.toThrow(
      "Erro ao criar empresa: Nao foi possivel localizar o endereco com precisao de rua dentro do territorio selecionado.",
    );

    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.createBusinessRpc).not.toHaveBeenCalled();
  });

  it("keeps non-address updates free from geocoding and Address writes", async () => {
    await updateBusiness("profile-1", {
      description: "Descricao atualizada com conteudo suficiente",
    });

    expect(mocks.resolveAddress).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Descricao atualizada com conteudo suficiente",
      }),
      currentBusiness,
    );
    expect(mocks.updateAddress).not.toHaveBeenCalled();
    expect(mocks.createAddress).not.toHaveBeenCalled();
  });

  it("rejects incomplete coordinate pairs before geocoding or persistence", async () => {
    await expect(
      createBusiness({
        ...businessInput,
        address_street: "Rua Teste",
        latitude: -12.99,
      }),
    ).rejects.toThrow(
      "Erro ao criar empresa: Dados invalidos: longitude: Latitude e longitude devem ser informadas juntas",
    );

    expect(mocks.resolveAddress).not.toHaveBeenCalled();
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.createBusinessRpc).not.toHaveBeenCalled();
  });

  it("routes network creation to NetworkService instead of creating a competing structure", async () => {
    await expect(
      createBusiness({
        ...businessInput,
        business_role: "brand_hub",
      }),
    ).rejects.toThrow(
      "Erro ao criar empresa: Brand hubs e filiais devem ser criados pelo NetworkService",
    );

    expect(mocks.createBusinessRpc).not.toHaveBeenCalled();
  });

  it("rejects unsafe slug before Address or broker mutations", async () => {
    await expect(
      updateBusiness("profile-1", {
        name: "Empresa Teste",
        slug: "restaurante-central",
      }),
    ).rejects.toThrow(
      "Erro ao atualizar empresa: O link publico esta muito diferente do nome do negocio. Ajuste para manter autenticidade.",
    );

    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.updateAddress).not.toHaveBeenCalled();
    expect(mocks.updateBusinessRpc).not.toHaveBeenCalled();
  });

  it("confirms non-structural updates from the broker without a second read", async () => {
    const updated = await updateBusiness("profile-1", {
      name: "Empresa Renomeada",
    });

    expect(mocks.updateBusinessRpc).toHaveBeenCalledWith("profile-1", {
      operationId: expect.any(String),
      businessPatch: {
        business_name: "Empresa Renomeada",
      },
      addressPatch: null,
      contactChannels: null,
      businessHours: null,
    });
    expect(mocks.updateAddress).not.toHaveBeenCalled();
    expect(updated).toEqual({ profile_id: "profile-1" });
    expect(mocks.getBusinessById).toHaveBeenCalledTimes(1);
  });

  it("never represents an already committed update as failed when detail reads are down", async () => {
    mocks.getBusinessById
      .mockResolvedValueOnce(currentBusiness)
      .mockRejectedValueOnce(new Error("Public read model unavailable"));

    await expect(
      updateBusiness("profile-1", { description: "Descrição revisada" }),
    ).resolves.toEqual({ profile_id: "profile-1" });

    expect(mocks.updateBusinessRpc).toHaveBeenCalledTimes(1);
    expect(mocks.getBusinessById).toHaveBeenCalledTimes(1);
  });

  it("never dispatches mixed explicit Address IDs and new physical address patches", async () => {
    const addressId = "00000000-0000-4000-8000-000000000222";

    await expect(updateBusiness("profile-1", {
      address_id: addressId,
      address_complement: "Sala que seria ignorada",
    })).rejects.toThrow("Escolha um endereco existente ou informe novos dados fisicos");

    await expect(createBusiness({
      ...businessInput,
      address_id: addressId,
      address_street: "Rua que seria ignorada",
    })).rejects.toThrow("Escolha um endereco existente ou informe novos dados fisicos");

    expect(mocks.createBusinessRpc).not.toHaveBeenCalled();
    expect(mocks.updateBusinessRpc).not.toHaveBeenCalled();
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.updateAddress).not.toHaveBeenCalled();
  });

  it("stages an existing Address change as a broker-owned Address patch", async () => {
    const previous = {
      id: "old-address",
      location_id: businessInput.location_id,
      street: "Rua Conservada",
      number: "42",
      latitude: -12.981,
      longitude: -38.451,
      precision: "street",
      geocoding_source: "nominatim_osm",
      geocoding_confidence: 0.87,
      geocoded_at: "2026-08-17T12:00:00.000Z",
    };
    mocks.getBusinessById.mockResolvedValue({
      ...currentBusiness,
      address_id: "old-address",
      address: { street: "Rua Conservada", number: "42" },
    });
    mocks.resolveAddress.mockResolvedValue({
      locationId: businessInput.location_id,
      postalCode: "40000-000",
      street: "Rua Conservada",
      number: "42",
      complement: "Sala 12",
    });
    mocks.getAddressById.mockResolvedValue(previous);

    await expect(updateBusiness("profile-1", {
      address_complement: "Sala 12",
    })).resolves.toEqual({ profile_id: "profile-1" });

    expect(mocks.getAddressById).toHaveBeenCalledWith("old-address");
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.updateAddress).not.toHaveBeenCalled();
    expect(mocks.updateBusinessRpc).toHaveBeenCalledWith(
      "profile-1",
      expect.objectContaining({
        operationId: expect.any(String),
        addressPatch: expect.objectContaining({
          location_id: businessInput.location_id,
          street: "Rua Conservada",
          number: "42",
          complement: "Sala 12",
          latitude: previous.latitude,
          longitude: previous.longitude,
          precision: previous.precision,
          geocoding_source: previous.geocoding_source,
        }),
      }),
    );
  });

  it("leaves Address persistence to the broker when an update is rejected", async () => {
    mocks.getBusinessById.mockResolvedValue({
      ...currentBusiness, address_id: "old-address",
    });
    mocks.updateBusinessRpc.mockResolvedValue({
      success: false, error: "Transaction rejected",
    });

    await expect(updateBusiness("profile-1", {
      address_street: "Rua Revisada",
      address_number: "9",
    })).rejects.toThrow("Transaction rejected");

    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.updateAddress).not.toHaveBeenCalled();
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("reconciles a committed Address update after a lost response", async () => {
    mocks.getBusinessById.mockResolvedValue({
      ...currentBusiness, address_id: "old-address",
    });
    mocks.updateBusinessRpc.mockRejectedValue(new Error("Response lost"));
    mocks.getBusinessOperation.mockResolvedValue({
      found: true,
      status: "committed",
      result: {
        success: true,
        data: {
          profile_id: "profile-1",
          business_data_id: "business-data-1",
        },
      },
    });

    await expect(updateBusiness("profile-1", {
      address_street: "Rua Revisada",
      address_number: "9",
    })).resolves.toEqual({ profile_id: "profile-1" });

    const operationId = mocks.updateBusinessRpc.mock.calls[0]?.[1]?.operationId;
    expect(mocks.getBusinessOperation).toHaveBeenCalledWith(operationId);
    expect(mocks.updateBusinessRpc).toHaveBeenCalledWith(
      "profile-1",
      expect.objectContaining({
        operationId,
        addressPatch: expect.objectContaining({
          street: "Rua Revisada",
          number: "9",
        }),
      }),
    );
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.updateAddress).not.toHaveBeenCalled();
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("does not write either Address or Business if prior address cannot be read", async () => {
    mocks.getBusinessById.mockResolvedValue({
      ...currentBusiness, address_id: "old-address",
    });
    mocks.resolveAddress.mockResolvedValue({
      locationId: businessInput.location_id,
      postalCode: null,
      street: "Rua Conservada",
      number: "42",
      complement: "Sala 14",
    });
    mocks.getAddressById.mockResolvedValue(null);

    await expect(updateBusiness("profile-1", {
      address_complement: "Sala 14",
    })).rejects.toThrow("Endereco atual nao encontrado");

    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.updateAddress).not.toHaveBeenCalled();
    expect(mocks.updateBusinessRpc).not.toHaveBeenCalled();
  });

  it("fails before dispatch if the old geocoding evidence cannot be safely reused", async () => {
    mocks.getBusinessById.mockResolvedValue({
      ...currentBusiness, address_id: "old-address",
    });
    mocks.resolveAddress.mockResolvedValue({
      locationId: businessInput.location_id,
      postalCode: null,
      street: "Rua do Pedido",
      number: "42",
      complement: "Sala 2",
    });
    mocks.getAddressById.mockResolvedValue({
      id: "old-address",
      location_id: businessInput.location_id,
      street: "Rua Diferente",
      number: "42",
      latitude: -12.98,
      longitude: -38.45,
    });

    await expect(updateBusiness("profile-1", {
      address_complement: "Sala 2",
    })).rejects.toThrow("Endereco alterado precisa de nova verificacao");
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.updateAddress).not.toHaveBeenCalled();
    expect(mocks.updateBusinessRpc).not.toHaveBeenCalled();
  });

  it("commits a new Address patch with the Business update in one broker call", async () => {
    mocks.getBusinessById.mockResolvedValue({
      ...currentBusiness,
      address_id: null,
    });

    await expect(updateBusiness("profile-1", {
      address_street: "Rua Confirmada",
      address_number: "22",
    })).resolves.toEqual({ profile_id: "profile-1" });

    expect(mocks.updateBusinessRpc).toHaveBeenCalledWith(
      "profile-1",
      expect.objectContaining({
        operationId: expect.any(String),
        addressPatch: expect.objectContaining({
          street: "Rua Confirmada",
          number: "22",
        }),
      }),
    );
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("does not invent a confirmed update without the matching broker receipt", async () => {
    for (const data of [undefined, { profile_id: "different-profile" }]) {
      mocks.updateBusinessRpc.mockResolvedValue({ success: true, data });

      await expect(
        updateBusiness("profile-1", {
          description: "Atualizacao com recibo faltante ou divergente",
        }),
      ).rejects.toBeInstanceOf(BusinessBrokerOutcomeUnknownError);
    }

    expect(mocks.updateBusinessRpc).toHaveBeenCalledTimes(2);
  });

  it("preserves an Address on a success flag with a mismatched update receipt", async () => {
    mocks.createAddress.mockResolvedValue({ id: "address-mismatched-receipt" });
    mocks.updateBusinessRpc.mockResolvedValue({
      success: true,
      data: { profile_id: "other-profile" },
    });

    await expect(
      updateBusiness("profile-1", {
        location_id: businessInput.location_id,
        address_street: "Rua Recibo Divergente",
      }),
    ).rejects.toBeInstanceOf(BusinessBrokerOutcomeUnknownError);
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("preserves a possible committed Address after an ambiguous update", async () => {
    mocks.createAddress.mockResolvedValue({ id: "address-uncertain-update" });
    mocks.updateBusinessRpc.mockRejectedValue(new Error("Connection dropped"));

    await expect(
      updateBusiness("profile-1", {
        location_id: businessInput.location_id,
        address_street: "Rua Atualizacao Incerta",
        address_number: "24",
      }),
    ).rejects.toBeInstanceOf(BusinessBrokerOutcomeUnknownError);

    expect(mocks.updateBusinessRpc).toHaveBeenCalledTimes(1);
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("keeps a preflight update read failure distinct from an uncertain commit", async () => {
    mocks.getBusinessById.mockRejectedValue(new Error("Read model is unavailable"));

    await expect(updateBusiness("profile-1", {
      description: "Teste de leitura antes da atualizacao",
    })).rejects.toThrow("Erro ao atualizar empresa: Read model is unavailable");

    expect(mocks.updateBusinessRpc).not.toHaveBeenCalled();
  });

  it("does not need client-side Address compensation when an update is rejected", async () => {
    mocks.getBusinessById.mockResolvedValue({
      ...currentBusiness,
      address_id: null,
    });
    mocks.updateBusinessRpc.mockResolvedValue({
      success: false,
      error: "Update rejected",
    });

    await expect(updateBusiness("profile-1", {
      address_street: "Rua Rejeitada",
      address_number: "15",
    })).rejects.toThrow("Update rejected");

    expect(mocks.updateBusinessRpc).toHaveBeenCalledOnce();
    expect(mocks.createAddress).not.toHaveBeenCalled();
    expect(mocks.deleteAddress).not.toHaveBeenCalled();
  });

  it("rejects structural updates so NetworkService remains the single authority", async () => {
    const input: UpdateBusinessInput = {
      business_role: "standalone",
    };

    await expect(updateBusiness("profile-1", input)).rejects.toThrow(
      "Erro ao atualizar empresa: Campo estrutural business_role pertence ao NetworkService",
    );

    expect(mocks.getBusinessById).not.toHaveBeenCalled();
    expect(mocks.updateBusinessRpc).not.toHaveBeenCalled();
  });

  it("soft-deletes Business and Profile through one broker command", async () => {
    await expect(deleteBusiness("profile-1")).resolves.toBeUndefined();

    expect(mocks.deactivateBusinessRpc).toHaveBeenCalledTimes(1);
    expect(mocks.deactivateBusinessRpc).toHaveBeenCalledWith("profile-1");
  });

  it("nasce com fonte: link oficial declarado grava proveniencia do dono", async () => {
    mocks.recordCaptureSources.mockResolvedValue({
      recorded: 1,
      totalSources: 1,
      verdict: "verificado",
    });
    const created = await createBusiness({
      ...businessInput,
      instagram: "@empresa.teste",
    });
    expect(mocks.recordCaptureSources).toHaveBeenCalledWith(
      "profile-1",
      [
        expect.objectContaining({
          url: "https://www.instagram.com/empresa.teste/",
          method: "dono-confirmou",
        }),
      ],
    );
    expect(created.provenance).toEqual({
      status: "gravada",
      verdict: "verificado",
      recorded: 1,
    });
  });

  it("fonte explicita invalida recusa antes do broker", async () => {
    await expect(
      createBusiness({
        ...businessInput,
        provenance_sources: [
          {
            url: "http://inseguro.example",
            method: "site-oficial",
            captured_at: "2026-12-01",
          },
        ],
      }),
    ).rejects.toThrow("Fonte de captacao invalida");
    expect(mocks.createBusinessRpc).not.toHaveBeenCalled();
  });

  it("falha ao gravar fonte nao desfaz cadastro nem finge: pendente", async () => {
    mocks.recordCaptureSources.mockRejectedValue(new Error("RPC indisponivel"));
    const created = await createBusiness({
      ...businessInput,
      website: "https://empresa.example",
    });
    expect(created.profile_id).toBe("profile-1");
    expect(created.provenance).toEqual({
      status: "pendente",
      verdict: "verificado",
      recorded: 0,
    });
  });
});
