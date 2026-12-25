import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAccessibleProfiles: vi.fn(),
  updateOwnedProfile: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {},
  selectLooseRows: vi.fn(),
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {},
}));
vi.mock("@/core/session/state/SessionState", () => ({
  SessionState: {},
}));
vi.mock("../../ProfileRpcService", () => ({
  ProfileRpcService: {
    getAccessibleProfiles: mocks.getAccessibleProfiles,
    updateOwnedProfile: mocks.updateOwnedProfile,
  },
}));
vi.mock("@/core/business/services/business.profile-extension", () => ({
  getBusinessProfileExtension: vi.fn(),
  updateBusinessProfileExtension: vi.fn(),
}));
vi.mock("../professionalService", () => ({
  ProfessionalService: {},
}));
vi.mock("../driverService", () => ({
  DriverService: {},
}));
vi.mock("../profileMembersService", () => ({
  ProfileMembersService: { isManager: vi.fn(async () => false) },
}));
vi.mock("../runtimeProfileService", () => ({
  MultiProfileRuntimeService: {},
}));

import { MultiProfileService } from "../profileService";
import type { Profile } from "../types";

// Resumo que a sessão já tem em memória: sem bio/contato/localização.
// Hidratar o editor com ele e salvar apaga esses campos no servidor.
const summaryProfile = {
  id: "profile-1",
  user_id: "user-1",
  profile_type: "personal",
  handle: "joao_silva",
  display_name: "João",
  is_public: true,
} as unknown as Profile;

const fullProfile = {
  ...summaryProfile,
  bio: "Bio real",
  contact_email: "joao@example.com",
  phone: "+5571999999999",
  website: "https://example.com",
  location: "Salvador",
  street: "Rua A",
  state: "BA",
} as unknown as Profile;

const loadInput = {
  profileId: "profile-1",
  userId: "user-1",
  availableProfiles: [summaryProfile],
};

describe("editor de perfil: erro de leitura ≠ snapshot resumido (onda 292A)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("getProfileById propaga falha de leitura; null só para ausência", async () => {
    const failure = new Error("broker indisponível");
    mocks.getAccessibleProfiles.mockRejectedValueOnce(failure);
    await expect(
      MultiProfileService.getProfileById("profile-1"),
    ).rejects.toBe(failure);

    mocks.getAccessibleProfiles.mockResolvedValueOnce([]);
    await expect(
      MultiProfileService.getProfileById("profile-1"),
    ).resolves.toBeNull();
  });

  it("loadProfileEditor com leitura falha não hidrata do resumo (salvar apagaria bio/contato)", async () => {
    mocks.getAccessibleProfiles.mockRejectedValue(
      new Error("broker indisponível"),
    );

    const result = await MultiProfileService.loadProfileEditor(loadInput);

    expect(result.success).toBe(false);
    expect(result.data).toBeUndefined();
    expect(result.error).not.toBe("ACCESS_DENIED");
    expect(result.error).not.toBe("PROFILE_NOT_FOUND");
  });

  it("loadProfileEditor sem registro canônico é PROFILE_NOT_FOUND, não o resumo", async () => {
    mocks.getAccessibleProfiles.mockResolvedValue([]);

    const result = await MultiProfileService.loadProfileEditor(loadInput);

    expect(result.success).toBe(false);
    expect(result.error).toBe("PROFILE_NOT_FOUND");
    expect(result.data).toBeUndefined();
  });

  it("loadProfileEditor hidrata do registro canônico completo", async () => {
    mocks.getAccessibleProfiles.mockResolvedValue([fullProfile]);

    const result = await MultiProfileService.loadProfileEditor(loadInput);

    expect(result.success).toBe(true);
    expect(result.data?.baseForm.bio).toBe("Bio real");
    expect(result.data?.baseForm.contact_email).toBe("joao@example.com");
    expect(result.data?.baseForm.phone).toBe("+5571999999999");
  });

  it("updateProfile salvo sem recarga declara parcial honesto, não falha genérica", async () => {
    mocks.updateOwnedProfile.mockResolvedValue({
      success: true,
      data: { profile_id: "profile-1" },
    });
    mocks.getAccessibleProfiles.mockRejectedValue(
      new Error("broker indisponível"),
    );

    const result = await MultiProfileService.updateProfile("profile-1", {
      display_name: "João Novo",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("salvo");
    expect(result.error).toContain("recarregar");
  });

  it("updateProfile com recarga ok retorna o perfil atualizado", async () => {
    mocks.updateOwnedProfile.mockResolvedValue({
      success: true,
      data: { profile_id: "profile-1" },
    });
    mocks.getAccessibleProfiles.mockResolvedValue([fullProfile]);

    const result = await MultiProfileService.updateProfile("profile-1", {
      display_name: "João Novo",
    });

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe("profile-1");
  });
});
