import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listLatestDecisionsByDriverProfiles: vi.fn(),
  getAccessibleProfilesByIds: vi.fn(),
  getAccessibleProfileById: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({ supabase: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfilesByIds: mocks.getAccessibleProfilesByIds,
    getAccessibleProfileById: mocks.getAccessibleProfileById,
  },
}));
vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: {
    listLatestDecisionsByDriverProfiles: mocks.listLatestDecisionsByDriverProfiles,
  },
}));

import { AdminDriverModerationService } from "@/core/admin/services/AdminDriverModerationService";

describe("AdminDriverModerationService — erro nunca vira vazio (onda 314B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getModerationRows: falha de leitura rejeita em vez de mapa vazio (0 suspensos falso)", async () => {
    mocks.listLatestDecisionsByDriverProfiles.mockRejectedValue(new Error("rpc down"));
    mocks.getAccessibleProfilesByIds.mockResolvedValue([{ id: "d1", is_suspended: true }]);

    await expect(AdminDriverModerationService.getModerationRows(["d1"])).rejects.toThrow(
      "rpc down",
    );
  });

  it("getModerationRows: perfil ausente na leitura => is_suspended null (desconhecido), nunca false", async () => {
    mocks.listLatestDecisionsByDriverProfiles.mockResolvedValue(new Map());
    mocks.getAccessibleProfilesByIds.mockResolvedValue([]);

    const rows = await AdminDriverModerationService.getModerationRows(["d1"]);

    expect(rows.get("d1")?.is_suspended).toBeNull();
  });

  it("getModerationRows: suspenso comprovado continua suspenso; sem ids continua mapa vazio", async () => {
    mocks.listLatestDecisionsByDriverProfiles.mockResolvedValue(
      new Map([
        [
          "d1",
          { action: "rejected", reason: "doc invalido", created_at: "2026-12-01T00:00:00Z" },
        ],
      ]),
    );
    mocks.getAccessibleProfilesByIds.mockResolvedValue([
      { id: "d1", is_suspended: true, suspended_at: "2026-12-02T00:00:00Z" },
    ]);

    const rows = await AdminDriverModerationService.getModerationRows(["d1"]);
    expect(rows.get("d1")?.is_suspended).toBe(true);
    expect(rows.get("d1")?.verification_status).toBe("rejected");

    await expect(AdminDriverModerationService.getModerationRows([])).resolves.toEqual(new Map());
  });

  it("getFallbackSuspensionHistory: falha de leitura rejeita em vez de historico limpo []", async () => {
    mocks.getAccessibleProfileById.mockRejectedValue(new Error("rpc down"));

    await expect(
      AdminDriverModerationService.getFallbackSuspensionHistory("d1"),
    ).rejects.toThrow("rpc down");
  });

  it("getFallbackSuspensionHistory: perfil nao encontrado rejeita (ausente != sem suspensao)", async () => {
    mocks.getAccessibleProfileById.mockResolvedValue(null);

    await expect(
      AdminDriverModerationService.getFallbackSuspensionHistory("d1"),
    ).rejects.toThrow(/nao encontrado/);
  });

  it("getFallbackSuspensionHistory: perfil sem suspensao comprovada continua []", async () => {
    mocks.getAccessibleProfileById.mockResolvedValue({
      id: "d1",
      is_suspended: false,
      suspended_at: null,
    });

    await expect(
      AdminDriverModerationService.getFallbackSuspensionHistory("d1"),
    ).resolves.toEqual([]);
  });
});
