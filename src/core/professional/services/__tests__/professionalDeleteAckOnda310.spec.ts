import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProfessionalMutationSnapshot: vi.fn(),
  deactivateProfessional: vi.fn(),
}));

vi.mock("@/core/public-identity", () => ({
  PublicIdentityService: {
    normalize: vi.fn(),
    generateAvailableIdentifier: vi.fn(),
    canChangeIdentifier: vi.fn(),
    checkAvailability: vi.fn(),
  },
}));
vi.mock("@/core/public-identity/domain/professionalSlugSafety", () => ({
  evaluateProfessionalSlugSafety: vi.fn(),
  isProfessionalSlugSafetyBypassAllowed: vi.fn(),
}));
vi.mock("@/shared/schemas/professional/professionalSchemas", () => ({
  createProfessionalSchema: { safeParse: vi.fn() },
  updateProfessionalSchema: { safeParse: vi.fn() },
}));
vi.mock("@/shared/utils/sanitization", () => ({
  sanitizeString: vi.fn((v: unknown) => v),
  sanitizeArray: vi.fn((v: unknown) => v),
  sanitizeUrl: vi.fn((v: unknown) => v),
  sanitizeEmail: vi.fn((v: unknown) => v),
  sanitizePhone: vi.fn((v: unknown) => v),
}));
vi.mock("@/core/media/references/mediaAssetReference", () => ({
  normalizeMediaAssetReference: vi.fn((v: unknown) => v),
}));
vi.mock("@/core/contact", () => ({
  EntityContactService: {
    buildPatch: vi.fn(() => []),
    patchOwnedChannels: vi.fn(),
  },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: vi.fn() },
}));
vi.mock("@/core/profiles/services/ProfileRpcService", () => ({
  ProfileRpcService: {
    deactivateProfessional: mocks.deactivateProfessional,
    createProfessional: vi.fn(),
    updateProfessionalData: vi.fn(),
  },
}));
vi.mock("../professional.queries", () => ({
  generateUniqueProfessionalSlug: vi.fn(),
  getProfessionalById: vi.fn(),
  getProfessionalDataIdByProfileId: vi.fn(),
  getProfessionalMutationSnapshot: mocks.getProfessionalMutationSnapshot,
  validateAvailableProfessionalSlug: vi.fn(),
}));

import { deleteProfessionalWithProfile } from "../professional.profile-lifecycle";

const snapshot = {
  id: "prof-1",
  profile_id: "profile-1",
  slug: "prof-1",
  metadata: null,
  professional_name: "Prof Um",
  is_verified: false,
};

describe("deleteProfessionalWithProfile ack (onda 310A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProfessionalMutationSnapshot.mockResolvedValue(snapshot);
  });

  it("aceita sucesso só com eco do profile_id comandado", async () => {
    mocks.deactivateProfessional.mockResolvedValue({
      success: true,
      data: { profile_id: "profile-1" },
    });
    await expect(deleteProfessionalWithProfile("prof-1")).resolves.toBeUndefined();
    expect(mocks.deactivateProfessional).toHaveBeenCalledWith("profile-1");
  });

  it.each([
    ["success string truthy", { success: "false", data: { profile_id: "profile-1" } }],
    ["sem eco de alvo", { success: true }],
    ["eco de outro perfil", { success: true, data: { profile_id: "profile-2" } }],
    ["ack nulo", null],
    ["ack boolean", true],
  ])("rejeita ack divergente: %s", async (_label, ack) => {
    mocks.deactivateProfessional.mockResolvedValue(ack);
    await expect(deleteProfessionalWithProfile("prof-1")).rejects.toThrow(
      "Erro ao desativar profissional",
    );
  });

  it("propaga erro do broker quando success é false", async () => {
    mocks.deactivateProfessional.mockResolvedValue({
      success: false,
      error: "Sem permissao",
    });
    await expect(deleteProfessionalWithProfile("prof-1")).rejects.toThrow(
      "Sem permissao",
    );
  });

  it("não desativa snapshot de outro alvo", async () => {
    mocks.getProfessionalMutationSnapshot.mockResolvedValue({
      ...snapshot,
      id: "prof-9",
      profile_id: "profile-9",
    });
    await expect(deleteProfessionalWithProfile("prof-1")).rejects.toThrow(
      "Resposta invalida",
    );
    expect(mocks.deactivateProfessional).not.toHaveBeenCalled();
  });

  it("rejeita id vazio antes de ler/desativar", async () => {
    await expect(deleteProfessionalWithProfile("  ")).rejects.toThrow(
      "nao encontrado",
    );
    expect(mocks.getProfessionalMutationSnapshot).not.toHaveBeenCalled();
    expect(mocks.deactivateProfessional).not.toHaveBeenCalled();
  });

  it("snapshot ausente é erro, nunca sucesso", async () => {
    mocks.getProfessionalMutationSnapshot.mockResolvedValue(null);
    await expect(deleteProfessionalWithProfile("prof-1")).rejects.toThrow(
      "nao encontrado",
    );
    expect(mocks.deactivateProfessional).not.toHaveBeenCalled();
  });
});
