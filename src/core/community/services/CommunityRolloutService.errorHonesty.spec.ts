import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 292B (Comunidade, pacote pre-flip) — rollout: erro de leitura
// nao e "modulo inativo". Antes, CommunityRolloutService engolia toda
// falha e devolvia false/null: o useCommunityRollout (que ja tem
// estado de erro + refresh) nunca via o erro, e uma falha transitoria
// era apresentada como "Community nao esta disponivel nesta
// localizacao" definitiva, sem caminho de retry. Sem flip de modulo:
// inativo real continua false/bloqueado; so o erro passa a propagar.

const mocks = vi.hoisted(() => ({
  isModuleActive: vi.fn(),
  getEffectiveRollout: vi.fn(),
  getModuleConfig: vi.fn(),
  setModuleRollout: vi.fn(),
  getActiveLocationId: vi.fn(),
}));

vi.mock("@/core/rollout/services/RolloutService", () => ({
  RolloutService: class {
    isModuleActive = mocks.isModuleActive;
    getEffectiveRollout = mocks.getEffectiveRollout;
    getModuleConfig = mocks.getModuleConfig;
    setModuleRollout = mocks.setModuleRollout;
  },
}));

vi.mock("@/core/rollout/repositories/createRolloutRepository", () => ({
  createRolloutRepository: () => ({}),
}));

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));

vi.mock("./CommunityLocationService", () => ({
  communityLocationService: {
    getActiveLocationId: mocks.getActiveLocationId,
  },
}));

import { CommunityRolloutService } from "./CommunityRolloutService";

const LOCATION_ID = "11111111-1111-4111-8111-111111111111";
const BOOM = new Error("rollout boom");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getActiveLocationId.mockReturnValue(LOCATION_ID);
});

describe("CommunityRolloutService — erro nao vira inativo", () => {
  it("isCommunityActiveForLocation: erro rejeita, nunca resolve false", async () => {
    mocks.isModuleActive.mockRejectedValue(BOOM);
    await expect(
      new CommunityRolloutService().isCommunityActiveForLocation(LOCATION_ID),
    ).rejects.toBe(BOOM);
  });

  it("isCommunityActive: erro rejeita, nunca resolve false", async () => {
    mocks.isModuleActive.mockRejectedValue(BOOM);
    await expect(
      new CommunityRolloutService().isCommunityActive(),
    ).rejects.toBe(BOOM);
  });

  it("getCommunityRolloutForLocation: erro rejeita, nunca resolve null", async () => {
    mocks.getEffectiveRollout.mockRejectedValue(BOOM);
    await expect(
      new CommunityRolloutService().getCommunityRolloutForLocation(
        LOCATION_ID,
      ),
    ).rejects.toBe(BOOM);
  });

  it("getCommunityConfigForLocation: erro rejeita, nunca resolve null", async () => {
    mocks.getModuleConfig.mockRejectedValue(BOOM);
    await expect(
      new CommunityRolloutService().getCommunityConfigForLocation(
        LOCATION_ID,
      ),
    ).rejects.toBe(BOOM);
  });

  it("checkAccessForLocation: erro rejeita, nao afirma indisponibilidade", async () => {
    mocks.isModuleActive.mockRejectedValue(BOOM);
    await expect(
      new CommunityRolloutService().checkAccessForLocation(LOCATION_ID),
    ).rejects.toBe(BOOM);
  });

  it("inativo real continua false e acesso bloqueado com motivo", async () => {
    mocks.isModuleActive.mockResolvedValue({ is_active: false });
    const service = new CommunityRolloutService();
    await expect(
      service.isCommunityActiveForLocation(LOCATION_ID),
    ).resolves.toBe(false);
    await expect(
      service.checkAccessForLocation(LOCATION_ID),
    ).resolves.toEqual({
      blocked: true,
      reason: "Community não está disponível nesta localização",
    });
  });

  it("ativo real, rollout e config reais passam intactos", async () => {
    const rollout = { status: "active", config: { x: 1 } };
    mocks.isModuleActive.mockResolvedValue({ is_active: true });
    mocks.getEffectiveRollout.mockResolvedValue({
      effective_rollout: rollout,
    });
    mocks.getModuleConfig.mockResolvedValue({ config: { x: 1 } });
    const service = new CommunityRolloutService();
    await expect(
      service.isCommunityActiveForLocation(LOCATION_ID),
    ).resolves.toBe(true);
    await expect(
      service.getCommunityRolloutForLocation(LOCATION_ID),
    ).resolves.toBe(rollout);
    await expect(
      service.getCommunityConfigForLocation(LOCATION_ID),
    ).resolves.toEqual({ x: 1 });
    await expect(
      service.checkAccessForLocation(LOCATION_ID),
    ).resolves.toEqual({ blocked: false });
  });

  it("sem localizacao continua false/null sem consultar o rollout", async () => {
    mocks.getActiveLocationId.mockReturnValue(null);
    const service = new CommunityRolloutService();
    await expect(service.isCommunityActive()).resolves.toBe(false);
    await expect(service.getCommunityRollout()).resolves.toBeNull();
    await expect(service.getCommunityConfig()).resolves.toBeNull();
    expect(mocks.isModuleActive).not.toHaveBeenCalled();
    expect(mocks.getEffectiveRollout).not.toHaveBeenCalled();
    expect(mocks.getModuleConfig).not.toHaveBeenCalled();
  });
});
