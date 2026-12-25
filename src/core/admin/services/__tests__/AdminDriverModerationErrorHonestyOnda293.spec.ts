/**
 * Onda 293a — AdminDriverModerationService: erro de leitura propaga.
 *
 * Antes: getModerationRows capturava erro e devolvia mapa vazio (motorista
 * suspenso aparecia ativo, suspendedDrivers=0) e getFallbackSuspensionHistory
 * devolvia [] (historico parecia vazio). Consumidores ja tem try/catch.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  listLatestDecisions: vi.fn(),
  getProfilesByIds: vi.fn(),
  getProfileById: vi.fn(),
}));

vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: {
    listLatestDecisionsByDriverProfiles: h.listLatestDecisions,
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfilesByIds: h.getProfilesByIds,
    getAccessibleProfileById: h.getProfileById,
  },
}));

import { AdminDriverModerationService } from "../AdminDriverModerationService";

describe("AdminDriverModerationService — honestidade de erro (onda 293a)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getModerationRows propaga erro das decisoes (nao mapa vazio)", async () => {
    h.listLatestDecisions.mockRejectedValue(new Error("rls denied"));
    h.getProfilesByIds.mockResolvedValue([]);
    await expect(
      AdminDriverModerationService.getModerationRows(["p1"]),
    ).rejects.toThrow("rls denied");
  });

  it("getModerationRows propaga erro dos perfis (suspenso nao vira ativo)", async () => {
    h.listLatestDecisions.mockResolvedValue(new Map());
    h.getProfilesByIds.mockRejectedValue(new Error("network down"));
    await expect(
      AdminDriverModerationService.getModerationRows(["p1"]),
    ).rejects.toThrow("network down");
  });

  it("getModerationRows caminho feliz mantem suspensao e verificacao", async () => {
    h.listLatestDecisions.mockResolvedValue(
      new Map([
        [
          "p1",
          {
            action: "approved",
            reason: null,
            created_at: "2026-12-01T00:00:00Z",
          },
        ],
      ]),
    );
    h.getProfilesByIds.mockResolvedValue([
      {
        id: "p1",
        is_suspended: true,
        suspended_at: "2026-12-10T00:00:00Z",
        suspended_until: null,
        suspension_reason: "fraude",
        updated_at: "2026-12-10T00:00:00Z",
      },
    ]);
    const rows = await AdminDriverModerationService.getModerationRows(["p1"]);
    expect(rows.get("p1")).toMatchObject({
      verification_status: "verified",
      is_suspended: true,
      suspension_reason: "fraude",
    });
  });

  it("getModerationRows sem ids nao consulta e devolve mapa vazio", async () => {
    const rows = await AdminDriverModerationService.getModerationRows([]);
    expect(rows.size).toBe(0);
    expect(h.listLatestDecisions).not.toHaveBeenCalled();
    expect(h.getProfilesByIds).not.toHaveBeenCalled();
  });

  it("getFallbackSuspensionHistory propaga erro (nao [])", async () => {
    h.getProfileById.mockRejectedValue(new Error("rls denied"));
    await expect(
      AdminDriverModerationService.getFallbackSuspensionHistory("p1"),
    ).rejects.toThrow("rls denied");
  });

  it("getFallbackSuspensionHistory caminho feliz e perfil ausente", async () => {
    h.getProfileById.mockResolvedValue({
      id: "p1",
      is_suspended: false,
      suspended_at: "2026-12-10T00:00:00Z",
      suspended_until: null,
      suspension_reason: "fraude",
      updated_at: "2026-12-12T00:00:00Z",
    });
    const history =
      await AdminDriverModerationService.getFallbackSuspensionHistory("p1");
    expect(history.map((entry) => entry.action)).toEqual([
      "reactivated",
      "suspended",
    ]);

    h.getProfileById.mockResolvedValue(null);
    // Perfil ausente não prova histórico limpo: rejeita (fail-closed).
    await expect(
      AdminDriverModerationService.getFallbackSuspensionHistory("p2"),
    ).rejects.toThrow(/nao encontrado/);
  });
});
