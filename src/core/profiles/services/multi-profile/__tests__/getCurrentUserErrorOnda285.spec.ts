import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  from: vi.fn(),
  runtimeGetMyProfiles: vi.fn(),
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: mocks.getCurrentUser },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
  selectLooseRows: vi.fn(),
}));

vi.mock("../../ProfileRpcService", () => ({
  ProfileRpcService: {},
}));

vi.mock("@/core/business/services/business.profile-extension", () => ({
  getBusinessProfileExtension: vi.fn(),
  updateBusinessProfileExtension: vi.fn(),
}));

vi.mock("../professionalService", () => ({ ProfessionalService: {} }));
vi.mock("../driverService", () => ({ DriverService: {} }));
vi.mock("../runtimeProfileService", () => ({
  MultiProfileRuntimeService: { getMyProfiles: mocks.runtimeGetMyProfiles },
}));

import { SessionState } from "@/core/session/state/SessionState";
import { ProfileMembersService } from "../profileMembersService";
import { MultiProfileService } from "../profileService";

describe("chamadores Conta de getCurrentUser: erro ≠ deslogado/vazio (onda 285A)", () => {
  beforeEach(() => {
    SessionState.clear();
    vi.clearAllMocks();
  });

  it("getMyProfiles propaga erro de sessão em vez de []", async () => {
    const failure = new Error("session read failed");
    mocks.getCurrentUser.mockRejectedValue(failure);

    await expect(MultiProfileService.getMyProfiles()).rejects.toBe(failure);
    expect(mocks.runtimeGetMyProfiles).not.toHaveBeenCalled();
  });

  it("getMyProfiles retorna [] somente para deslogado confirmado", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);

    await expect(MultiProfileService.getMyProfiles()).resolves.toEqual([]);
    expect(mocks.runtimeGetMyProfiles).not.toHaveBeenCalled();
  });

  it("addMember deslogado falha sem inserir membro sem ator", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);

    const result = await ProfileMembersService.addMember("profile-1", "user-2");

    expect(result.success).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("addMember com erro de sessão falha sem inserir", async () => {
    mocks.getCurrentUser.mockRejectedValue(new Error("session read failed"));

    const result = await ProfileMembersService.addMember("profile-1", "user-2");

    expect(result.success).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("addMember autenticado insere com invited_by do ator", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
    const single = vi.fn().mockResolvedValue({
      data: { profile_id: "profile-1", user_id: "user-2" },
      error: null,
    });
    const insert = vi.fn(() => ({ select: () => ({ single }) }));
    mocks.from.mockReturnValue({ insert });

    const result = await ProfileMembersService.addMember("profile-1", "user-2");

    expect(result.success).toBe(true);
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ invited_by: "user-1" }),
    );
  });
});
