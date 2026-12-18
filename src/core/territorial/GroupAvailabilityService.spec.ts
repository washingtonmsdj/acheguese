import { beforeEach, describe, expect, it, vi } from "vitest";
import { ModuleKey, RolloutStatus } from "@/core/rollout/types";

const mocks = vi.hoisted(() => ({
  findWithMembers: vi.fn(),
  findByModuleAndLocations: vi.fn(),
  isModuleActive: vi.fn(),
}));

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));
vi.mock(
  "@/core/territorial/repositories/createTerritorialGroupRepository",
  () => ({
    createTerritorialGroupRepository: () => ({
      findWithMembers: mocks.findWithMembers,
    }),
  }),
);
vi.mock("@/core/rollout/repositories/createRolloutRepository", () => ({
  createRolloutRepository: () => ({
    findByModuleAndLocations: mocks.findByModuleAndLocations,
  }),
}));
vi.mock("@/core/rollout/services/RolloutService", () => ({
  RolloutService: class {
    isModuleActive = mocks.isModuleActive;
  },
}));

import { GroupAvailabilityService } from "./GroupAvailabilityService";

function member(id: string, status = "active") {
  return { id, status } as never;
}

function group(members: unknown[], id = "group-1") {
  return { id, members } as never;
}

function explicit(locationId: string, status: string, moduleKey = ModuleKey.BUSINESS) {
  return {
    id: `rollout-${locationId}`,
    location_id: locationId,
    module_key: moduleKey,
    status,
    config: null,
    created_at: "",
    updated_at: "",
  };
}

describe("GroupAvailabilityService (onda 323B)", () => {
  const service = new GroupAvailabilityService();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findByModuleAndLocations.mockResolvedValue(new Map());
    mocks.isModuleActive.mockResolvedValue({ is_active: true });
  });

  it("erro de heranca propaga em vez de virar membro inativo", async () => {
    mocks.findWithMembers.mockResolvedValue(group([member("a"), member("b")]));
    mocks.isModuleActive
      .mockResolvedValueOnce({ is_active: true })
      .mockRejectedValueOnce(new Error("leitura falhou"));

    await expect(
      service.getGroupModuleAvailability("group-1", ModuleKey.BUSINESS),
    ).rejects.toThrow("leitura falhou");
  });

  it("full comprovado com explicito + heranca; duplicado conta uma vez", async () => {
    mocks.findWithMembers.mockResolvedValue(
      group([member("a"), member("a"), member("b"), member("c", "inactive")]),
    );
    mocks.findByModuleAndLocations.mockResolvedValue(
      new Map([["a", explicit("a", RolloutStatus.ACTIVE)]]),
    );

    const result = await service.getGroupModuleAvailability(
      "group-1",
      ModuleKey.BUSINESS,
    );
    expect(result).toMatchObject({
      availability: "full",
      active_member_ids: ["a", "b"],
      total_active_members: 2,
      active_module_members: 2,
    });
    expect(mocks.findByModuleAndLocations).toHaveBeenCalledWith(
      ModuleKey.BUSINESS,
      ["a", "b"],
    );
  });

  it("grupo de outro id, membro sem id e entradas invalidas falham fechado", async () => {
    mocks.findWithMembers.mockResolvedValue(group([member("a")], "outro-grupo"));
    await expect(
      service.getGroupModuleAvailability("group-1", ModuleKey.BUSINESS),
    ).rejects.toThrow(/nao corresponde/);

    mocks.findWithMembers.mockResolvedValue(group([member("  ")]));
    await expect(
      service.getGroupModuleAvailability("group-1", ModuleKey.BUSINESS),
    ).rejects.toThrow(/sem id valido/);

    await expect(
      service.getGroupModuleAvailability(" ", ModuleKey.BUSINESS),
    ).rejects.toThrow(/groupId invalido/);
    await expect(
      service.getGroupModuleAvailability("group-1", "nope" as ModuleKey),
    ).rejects.toThrow(/desconhecida/);
  });

  it("rollout explicito de outro modulo/membro ou status desconhecido falha fechado", async () => {
    mocks.findWithMembers.mockResolvedValue(group([member("a")]));

    mocks.findByModuleAndLocations.mockResolvedValue(
      new Map([["a", explicit("a", RolloutStatus.ACTIVE, ModuleKey.SERVICES)]]),
    );
    await expect(
      service.getGroupModuleAvailability("group-1", ModuleKey.BUSINESS),
    ).rejects.toThrow(/nao corresponde/);

    mocks.findByModuleAndLocations.mockResolvedValue(
      new Map([["a", explicit("a", "paused")]]),
    );
    await expect(
      service.getGroupModuleAvailability("group-1", ModuleKey.BUSINESS),
    ).rejects.toThrow(/nao corresponde/);

    mocks.findByModuleAndLocations.mockResolvedValue({} as never);
    await expect(
      service.getGroupModuleAvailability("group-1", ModuleKey.BUSINESS),
    ).rejects.toThrow(/fora do contrato/);
  });

  it("heranca fora do contrato falha fechado; grupo ausente segue none comprovado", async () => {
    mocks.findWithMembers.mockResolvedValue(group([member("a")]));
    mocks.isModuleActive.mockResolvedValue({ is_active: "yes" });
    await expect(
      service.getGroupModuleAvailability("group-1", ModuleKey.BUSINESS),
    ).rejects.toThrow(/fora do contrato/);

    mocks.findWithMembers.mockResolvedValue(null);
    await expect(
      service.getGroupModuleAvailability("group-1", ModuleKey.BUSINESS),
    ).resolves.toMatchObject({ availability: "none", total_active_members: 0 });
  });
});
