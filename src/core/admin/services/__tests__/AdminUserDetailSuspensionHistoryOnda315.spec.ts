import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 315A: historico de suspensoes do detalhe do usuario.
// Antes: cada evento (inclusive a reativacao) virava uma
// "suspensao" — contagem inflada e card duplicado; a mesma
// reativacao fechava todas as suspensoes anteriores; varias
// suspensoes podiam ficar ativas juntas; e perfil atualmente
// suspenso sem suspensao aberta nos eventos aparecia como
// "tudo removido". Agora: uma entrada por suspensao, pareada
// com a reativacao que a fecha, no maximo uma ativa.

const mocks = vi.hoisted(() => ({
  driverDetail: vi.fn(),
  listEvents: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getAccessibleProfilesByIds: vi.fn(async () => []) },
}));
vi.mock("@/core/admin/services/AdminDriverDetailReadService", () => ({
  AdminDriverDetailReadService: { get: mocks.driverDetail },
}));
vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: { listByDriverProfile: mocks.listEvents },
}));

import { AdminUserDetailService } from "../AdminUserDetailService";

const driver = {
  id: "profile-1",
  user_id: "user-1",
  profile_type: "driver",
  is_suspended: false,
};

const event = (over: Record<string, unknown>) => ({
  id: "ev-1",
  driver_profile_id: "profile-1",
  admin_profile_id: "admin-1",
  admin_name: "Admin Um",
  action: "suspended",
  reason: "Fraude",
  metadata: {},
  created_at: "2026-12-01T10:00:00.000Z",
  ...over,
});

beforeEach(() => {
  mocks.driverDetail.mockReset().mockResolvedValue(null);
  mocks.listEvents.mockReset().mockResolvedValue([]);
});

describe("loadModerationContext — pareamento (onda 315A)", () => {
  it("suspensao + reativacao = uma entrada fechada, nao duas", async () => {
    mocks.listEvents.mockResolvedValue([
      event({ id: "ev-2", action: "reactivated", reason: null, created_at: "2026-12-05T10:00:00.000Z" }),
      event({}),
    ]);
    const { suspensionHistory } =
      await AdminUserDetailService.loadModerationContext(driver);
    expect(suspensionHistory).toHaveLength(1);
    expect(suspensionHistory[0]).toMatchObject({
      id: "ev-1",
      reason: "Fraude",
      lifted_at: "2026-12-05T10:00:00.000Z",
      lifted_by: "admin-1",
      is_active: false,
    });
  });

  it("uma reativacao fecha so a suspensao aberta mais recente", async () => {
    mocks.listEvents.mockResolvedValue([
      event({ id: "ev-1", created_at: "2026-12-01T10:00:00.000Z" }),
      event({ id: "ev-2", created_at: "2026-12-02T10:00:00.000Z" }),
      event({ id: "ev-3", action: "reactivated", created_at: "2026-12-03T10:00:00.000Z" }),
    ]);
    const { suspensionHistory } = await AdminUserDetailService.loadModerationContext({
      ...driver,
      is_suspended: true,
      suspended_until: "2027-01-01T00:00:00.000Z",
    });
    expect(suspensionHistory).toHaveLength(2);
    const active = suspensionHistory.filter((s) => s.is_active);
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe("ev-1");
    expect(active[0].suspended_until).toBe("2027-01-01T00:00:00.000Z");
    expect(suspensionHistory.find((s) => s.id === "ev-2")?.lifted_at).toBe(
      "2026-12-03T10:00:00.000Z",
    );
  });

  it("perfil suspenso sem suspensao aberta ganha entrada ativa do snapshot", async () => {
    mocks.listEvents.mockResolvedValue([
      event({}),
      event({ id: "ev-2", action: "reactivated", created_at: "2026-12-05T10:00:00.000Z" }),
    ]);
    const { suspensionHistory } = await AdminUserDetailService.loadModerationContext({
      ...driver,
      is_suspended: true,
      suspended_at: "2026-12-10T10:00:00.000Z",
      suspension_reason: "Nova denuncia",
    });
    expect(suspensionHistory).toHaveLength(2);
    expect(suspensionHistory[0]).toMatchObject({
      is_active: true,
      reason: "Nova denuncia",
      suspended_at: "2026-12-10T10:00:00.000Z",
    });
  });

  it("reativacao orfa lanca em vez de inventar suspensao", async () => {
    mocks.listEvents.mockResolvedValue([event({ action: "reactivated" })]);
    await expect(
      AdminUserDetailService.loadModerationContext(driver),
    ).rejects.toThrow("without a recorded suspension");
  });

  it("evento de outro perfil, duplicado ou sem data valida lanca", async () => {
    mocks.listEvents.mockResolvedValue([event({ driver_profile_id: "outro" })]);
    await expect(
      AdminUserDetailService.loadModerationContext(driver),
    ).rejects.toThrow("Invalid driver moderation event ack");

    mocks.listEvents.mockResolvedValue([event({}), event({})]);
    await expect(
      AdminUserDetailService.loadModerationContext(driver),
    ).rejects.toThrow("Invalid driver moderation event ack");

    mocks.listEvents.mockResolvedValue([event({ created_at: "lixo" })]);
    await expect(
      AdminUserDetailService.loadModerationContext(driver),
    ).rejects.toThrow("Invalid driver moderation event ack");
  });

  it("detalhe de motorista de outro alvo lanca", async () => {
    mocks.driverDetail.mockResolvedValue({ profile_id: "outro" });
    await expect(
      AdminUserDetailService.loadModerationContext(driver),
    ).rejects.toThrow("ack target mismatch");
  });

  it("snapshot invalido rejeita antes de ler; suspenso sem timestamp nao inventa agora", async () => {
    await expect(
      AdminUserDetailService.loadModerationContext({ ...driver, id: " " }),
    ).rejects.toThrow("Invalid admin moderation profile snapshot");
    expect(mocks.listEvents).not.toHaveBeenCalled();

    await expect(
      AdminUserDetailService.loadModerationContext({
        id: "profile-2",
        user_id: "user-2",
        profile_type: "personal",
        is_suspended: true,
      }),
    ).rejects.toThrow("without a suspension timestamp");
  });

  it("nao-motorista nao suspenso: historico vazio sem consultar eventos", async () => {
    const { suspensionHistory } = await AdminUserDetailService.loadModerationContext({
      id: "profile-2",
      user_id: "user-2",
      profile_type: "personal",
      is_suspended: false,
    });
    expect(suspensionHistory).toEqual([]);
    expect(mocks.listEvents).not.toHaveBeenCalled();
  });
});
