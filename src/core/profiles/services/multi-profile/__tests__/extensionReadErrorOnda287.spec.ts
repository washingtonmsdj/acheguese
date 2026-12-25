import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  getOwned: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: mocks.maybeSingle }),
      }),
    }),
  },
}));

vi.mock("@/core/professional/services/ProfessionalCredentialsService", () => ({
  ProfessionalCredentialsService: { getOwned: mocks.getOwned },
}));

vi.mock("@/core/profiles/services/ProfileRpcService", () => ({
  ProfileRpcService: {},
}));

vi.mock("@/core/mobility/services/driverDataSelfService", () => ({
  sanitizeDriverSelfServiceUpdate: (updates: Record<string, unknown>) => updates,
}));

import { DriverService } from "../driverService";
import { ProfessionalService } from "../professionalService";

describe("extensão do editor de perfil: erro de leitura ≠ extensão vazia (onda 287A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("profissional: erro de leitura propaga em vez de null/formulário vazio", async () => {
    const failure = { message: "permission denied", code: "42501" };
    mocks.maybeSingle.mockResolvedValue({ data: null, error: failure });

    await expect(ProfessionalService.getProfessionalData("profile-1")).rejects.toBe(failure);
    expect(mocks.getOwned).not.toHaveBeenCalled();
  });

  it("profissional: ausência real retorna null sem ler credenciais", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(ProfessionalService.getProfessionalData("profile-1")).resolves.toBeNull();
    expect(mocks.getOwned).not.toHaveBeenCalled();
  });

  it("profissional: erro do broker de credenciais propaga em vez de null", async () => {
    const failure = new Error("credentials broker unavailable");
    mocks.maybeSingle.mockResolvedValue({
      data: { id: "pro-1", profile_id: "profile-1", profession: "Eletricista" },
      error: null,
    });
    mocks.getOwned.mockRejectedValue(failure);

    await expect(ProfessionalService.getProfessionalData("profile-1")).rejects.toBe(failure);
  });

  it("profissional: linha existente hidrata com credenciais", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: { id: "pro-1", profile_id: "profile-1", profession: "Eletricista" },
      error: null,
    });
    mocks.getOwned.mockResolvedValue({ license_number: "123", license_state: "BA" });

    await expect(ProfessionalService.getProfessionalData("profile-1")).resolves.toMatchObject({
      profile_id: "profile-1",
      profession: "Eletricista",
      license_number: "123",
      license_state: "BA",
    });
  });

  it("motorista: erro de leitura propaga em vez de null/formulário vazio", async () => {
    const failure = { message: "network failure" };
    mocks.maybeSingle.mockResolvedValue({ data: null, error: failure });

    await expect(DriverService.getDriverData("profile-1")).rejects.toBe(failure);
  });

  it("motorista: ausência real retorna null e linha existente retorna os dados", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(DriverService.getDriverData("profile-1")).resolves.toBeNull();

    const row = { profile_id: "profile-1", vehicle_model: "Onix" };
    mocks.maybeSingle.mockResolvedValueOnce({ data: row, error: null });
    await expect(DriverService.getDriverData("profile-1")).resolves.toBe(row);
  });

  it("motorista: save sem alterações com erro de leitura não vira 'not found'", async () => {
    const failure = { message: "network failure" };
    mocks.maybeSingle.mockResolvedValue({ data: null, error: failure });

    const result = await DriverService.updateDriverData("profile-1", {});

    expect(result.success).toBe(false);
    expect(result.error).not.toBe("Driver data not found");
  });
});
