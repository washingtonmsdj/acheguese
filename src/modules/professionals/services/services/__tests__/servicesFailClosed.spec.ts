/**
 * #50 T1 — ServicesCoverageService / ServicesRolloutService /
 * ServicesLocationService. Mock só na fronteira infra (core/coverage,
 * core/rollout, repositórios e localização ativa); a regra fail-closed
 * do módulo — sem localização ou com erro, nada é liberado — é real.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const coverage = vi.hoisted(() => ({
  doesCover: vi.fn(),
  getCoverage: vi.fn(),
}));
const rollout = vi.hoisted(() => ({
  isModuleActive: vi.fn(),
  getEffectiveRollout: vi.fn(),
  getModuleConfig: vi.fn(),
}));
const location = vi.hoisted(() => ({
  activeLocationId: "loc-1" as string | null,
}));

vi.mock("@/core/coverage", () => ({
  CoverageService: class {
    doesCover = coverage.doesCover;
    getCoverage = coverage.getCoverage;
  },
  createCoverageRepository: () => ({}),
  createGeospatialPort: () => ({}),
  CoverageStatus: { ACTIVE: "active" },
}));
vi.mock("@/core/rollout/services/RolloutService", () => ({
  RolloutService: class {
    isModuleActive = rollout.isModuleActive;
    getEffectiveRollout = rollout.getEffectiveRollout;
    getModuleConfig = rollout.getModuleConfig;
  },
}));
vi.mock("@/core/rollout/repositories/createRolloutRepository", () => ({
  createRolloutRepository: () => ({}),
}));
vi.mock("@/core/rollout/types", () => ({
  ModuleKey: { SERVICES: "services" },
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));
vi.mock("../ServicesLocationService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../ServicesLocationService")>();
  return {
    ...actual,
    servicesLocationService: {
      getActiveLocationId: () => location.activeLocationId,
      hasActiveLocation: () => location.activeLocationId !== null,
    },
  };
});

import { ServicesCoverageService } from "../ServicesCoverageService";
import { ServicesLocationService } from "../ServicesLocationService";
import { ServicesRolloutService } from "../ServicesRolloutService";

beforeEach(() => {
  vi.clearAllMocks();
  location.activeLocationId = "loc-1";
});

describe("ServicesLocationService", () => {
  it("comportamento padrão não lista sem localização (fail-closed)", () => {
    expect(new ServicesLocationService().getDefaultBehavior()).toEqual({
      allowListing: false,
      showMessage: "Selecione uma localização para ver os prestadores da região",
      filterScope: "none",
    });
  });
});

describe("ServicesCoverageService", () => {
  const service = () => new ServicesCoverageService();

  it("sem localização ativa: não cobre, sem detalhes, booking inválido", async () => {
    location.activeLocationId = null;
    await expect(service().checkCoverageInActiveLocation("p1")).resolves.toBe(false);
    await expect(service().getCoverageDetails("p1")).resolves.toBeNull();
    await expect(service().filterProfessionalsByCoverage(["p1"])).resolves.toEqual([]);
    await expect(service().getCoverageMessage("p1")).resolves.toContain(
      "Selecione uma localização",
    );
    await expect(service().validateForBooking("p1")).resolves.toEqual({
      valid: false,
      reason: "Selecione uma localização para continuar",
    });
    expect(coverage.doesCover).not.toHaveBeenCalled();
  });

  it("erro do core vira não-cobre / lista vazia, nunca exceção", async () => {
    coverage.doesCover.mockRejectedValue(new Error("fora"));
    coverage.getCoverage.mockRejectedValue(new Error("fora"));
    await expect(service().checkCoverageInActiveLocation("p1")).resolves.toBe(false);
    await expect(service().getProfessionalServiceAreas("p1")).resolves.toEqual([]);
    await expect(service().getCoverageMessage("p1")).resolves.toBe(
      "Não atende nesta região",
    );
  });

  it("cobertura herdada de cidade tem mensagem própria; direta, genérica", async () => {
    coverage.doesCover.mockResolvedValue({
      covers: true,
      coverage: { coverage_type: "city" },
    });
    await expect(service().getCoverageMessage("p1")).resolves.toContain("herdada");
    coverage.doesCover.mockResolvedValue({
      covers: true,
      coverage: { coverage_type: "neighborhood" },
    });
    await expect(service().getCoverageMessage("p1")).resolves.toBe(
      "Atende nesta região",
    );
    await expect(service().validateForBooking("p1")).resolves.toEqual({
      valid: true,
    });
    expect(coverage.doesCover).toHaveBeenCalledWith({
      entity_type: "service_provider",
      entity_id: "p1",
      location_id: "loc-1",
    });
  });

  it("filtra só quem cobre e áreas retornam só o coverage", async () => {
    coverage.doesCover.mockImplementation(
      async ({ entity_id }: { entity_id: string }) => ({
        covers: entity_id === "p1",
      }),
    );
    await expect(
      service().filterProfessionalsByCoverage(["p1", "p2"]),
    ).resolves.toEqual(["p1"]);
    coverage.getCoverage.mockResolvedValue({
      coverages: [{ coverage: { id: "area-1" } }, { coverage: { id: "area-2" } }],
    });
    await expect(service().getProfessionalServiceAreas("p1")).resolves.toEqual([
      { id: "area-1" },
      { id: "area-2" },
    ]);
    expect(coverage.getCoverage).toHaveBeenCalledWith({
      entity_type: "service_provider",
      entity_id: "p1",
      status: "active",
    });
  });
});

describe("ServicesRolloutService", () => {
  const service = () => new ServicesRolloutService();

  it("sem localização: inativo, bloqueado, sem config", async () => {
    location.activeLocationId = null;
    await expect(service().isServicesActive()).resolves.toBe(false);
    await expect(service().getServicesRollout()).resolves.toBeNull();
    await expect(service().getServicesConfig()).resolves.toBeNull();
    await expect(service().checkAccess()).resolves.toEqual({
      blocked: true,
      reason: "Localização não selecionada",
    });
    expect(rollout.isModuleActive).not.toHaveBeenCalled();
  });

  it("módulo inativo na localização bloqueia com motivo; erro também bloqueia", async () => {
    rollout.isModuleActive.mockResolvedValue({ is_active: false });
    await expect(service().checkAccess()).resolves.toEqual({
      blocked: true,
      reason: "Módulo de serviços não está disponível nesta localização",
    });
    rollout.isModuleActive.mockRejectedValue(new Error("fora"));
    await expect(service().isServicesActive()).resolves.toBe(false);
    expect(rollout.isModuleActive).toHaveBeenCalledWith({
      module_key: "services",
      location_id: "loc-1",
    });
  });

  it("ativo libera; features/limites leem a config e ausente é false/null", async () => {
    rollout.isModuleActive.mockResolvedValue({ is_active: true });
    await expect(service().checkAccess()).resolves.toEqual({ blocked: false });

    rollout.getModuleConfig.mockResolvedValue({
      config: { features: ["leads"], limits: { max_leads: 10 } },
    });
    await expect(service().isFeatureEnabled("leads")).resolves.toBe(true);
    await expect(service().isFeatureEnabled("agenda")).resolves.toBe(false);
    await expect(service().getUsageLimits()).resolves.toEqual({ max_leads: 10 });

    rollout.getModuleConfig.mockResolvedValue({ config: null });
    await expect(service().isFeatureEnabled("leads")).resolves.toBe(false);
    await expect(service().getUsageLimits()).resolves.toBeNull();
  });
});
