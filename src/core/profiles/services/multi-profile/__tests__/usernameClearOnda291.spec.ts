import { beforeEach, describe, expect, it, vi } from "vitest";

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
  ProfileRpcService: {},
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
  ProfileMembersService: {},
}));
vi.mock("../runtimeProfileService", () => ({
  MultiProfileRuntimeService: {},
}));

import { MultiProfileService } from "../profileService";
import type { Profile, SaveProfileEditorInput } from "../types";

const savedProfile = {
  id: "profile-1",
  profile_type: "personal",
  handle: "joao_silva",
  display_name: "João",
} as unknown as Profile;

function input(
  overrides: Partial<SaveProfileEditorInput> = {},
): SaveProfileEditorInput {
  return {
    profile: { id: "profile-1", profile_type: "personal" },
    baseForm: { display_name: "João" },
    username: "joao_silva",
    originalUsername: "joao_silva",
    bizForm: {},
    proForm: {},
    drvForm: {},
    ...overrides,
  };
}

describe("saveProfileEditor: apagar username ≠ sucesso (onda 291A)", () => {
  let updateProfile: ReturnType<typeof vi.spyOn>;
  let updateHandle: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    updateProfile = vi
      .spyOn(MultiProfileService, "updateProfile")
      .mockResolvedValue({ success: true, data: savedProfile });
    vi.spyOn(
      MultiProfileService as never,
      "saveExtensionForms" as never,
    ).mockResolvedValue({ success: true } as never);
    updateHandle = vi
      .spyOn(MultiProfileService, "updateHandle")
      .mockResolvedValue({ success: true, data: { handle: "novo" } });
  });

  it.each(["", "   "])(
    "username apagado (%j) rejeita antes de persistir qualquer campo",
    async (username) => {
      const result = await MultiProfileService.saveProfileEditor(
        input({ username }),
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("não pode ficar vazio");
      expect(updateProfile).not.toHaveBeenCalled();
      expect(updateHandle).not.toHaveBeenCalled();
    },
  );

  it("username inalterado salva sem chamar updateHandle", async () => {
    const result = await MultiProfileService.saveProfileEditor(input());

    expect(result.success).toBe(true);
    expect(result.data?.handle).toBe("joao_silva");
    expect(updateHandle).not.toHaveBeenCalled();
  });

  it("perfil pessoal sem handle prévio pode salvar com username vazio", async () => {
    const result = await MultiProfileService.saveProfileEditor(
      input({ username: "", originalUsername: "" }),
    );

    expect(result.success).toBe(true);
    expect(updateHandle).not.toHaveBeenCalled();
  });

  it("username alterado com falha declara sucesso parcial com o motivo", async () => {
    updateHandle.mockResolvedValue({
      success: false,
      error: "nome já em uso",
    });

    const result = await MultiProfileService.saveProfileEditor(
      input({ username: "outro_nome" }),
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain("Perfil salvo");
    expect(result.error).toContain("nome já em uso");
  });

  it("username alterado com sucesso retorna o novo handle", async () => {
    const result = await MultiProfileService.saveProfileEditor(
      input({ username: "  outro_nome  " }),
    );

    expect(result.success).toBe(true);
    expect(updateHandle).toHaveBeenCalledWith("profile-1", "outro_nome");
    expect(result.data?.handle).toBe("outro_nome");
  });
});
