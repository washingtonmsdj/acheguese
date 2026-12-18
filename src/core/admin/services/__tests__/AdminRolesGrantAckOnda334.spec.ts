import { beforeEach, describe, expect, it, vi } from "vitest";

const broker = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: broker.invoke,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn() },
}));

import { adminRolesService } from "../AdminRolesService";
import { canCloseRoleMutationDialog } from "@/modules/admin/pages/adminRolesMutationState";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const EXPIRES_AT = "2027-01-15T12:00:00.000Z";

function grantAck(expiresAt: string | null | undefined) {
  return {
    action: "grantRole",
    userId: USER_ID,
    role: "moderator",
    roleRecordId: "role-record-1",
    ...(expiresAt === undefined ? {} : { expiresAt }),
  };
}

beforeEach(() => {
  broker.invoke.mockReset();
});

describe("AdminRolesService.grantRole — ack exato de expiracao (onda 334)", () => {
  it("aceita ack com a expiracao comandada (mesmo instante, outro formato)", async () => {
    broker.invoke.mockResolvedValue(grantAck("2027-01-15T09:00:00-03:00"));

    await expect(
      adminRolesService.grantRole({
        userId: USER_ID,
        role: "moderator",
        expiresAt: EXPIRES_AT,
      }),
    ).resolves.toBe(true);
  });

  it("rejeita ack permanente quando foi comandado role temporario", async () => {
    broker.invoke.mockResolvedValue(grantAck(null));

    await expect(
      adminRolesService.grantRole({
        userId: USER_ID,
        role: "moderator",
        expiresAt: EXPIRES_AT,
      }),
    ).rejects.toThrow(/acknowledgement/i);
  });

  it("rejeita ack com expiracao divergente da comandada", async () => {
    broker.invoke.mockResolvedValue(grantAck("2028-01-15T12:00:00.000Z"));

    await expect(
      adminRolesService.grantRole({
        userId: USER_ID,
        role: "moderator",
        expiresAt: EXPIRES_AT,
      }),
    ).rejects.toThrow(/acknowledgement/i);
  });

  it("rejeita ack sem o campo de expiracao", async () => {
    broker.invoke.mockResolvedValue(grantAck(undefined));

    await expect(
      adminRolesService.grantRole({
        userId: USER_ID,
        role: "moderator",
        expiresAt: EXPIRES_AT,
      }),
    ).rejects.toThrow(/acknowledgement/i);
  });

  it("aceita ack permanente (null) quando nenhum prazo foi comandado", async () => {
    broker.invoke.mockResolvedValue(grantAck(null));

    await expect(
      adminRolesService.grantRole({ userId: USER_ID, role: "moderator" }),
    ).resolves.toBe(true);
  });

  it("rejeita ack temporario quando foi comandado role permanente", async () => {
    broker.invoke.mockResolvedValue(grantAck(EXPIRES_AT));

    await expect(
      adminRolesService.grantRole({ userId: USER_ID, role: "moderator" }),
    ).rejects.toThrow(/acknowledgement/i);
  });

  it("rejeita expiracao comandada invalida sem chamar o broker", async () => {
    await expect(
      adminRolesService.grantRole({
        userId: USER_ID,
        role: "moderator",
        expiresAt: "nao-e-data",
      }),
    ).rejects.toThrow(/expiresAt/i);
    expect(broker.invoke).not.toHaveBeenCalled();
  });
});

describe("AdminRolesService.renewRole — ack de expiracao normalizado (onda 334)", () => {
  it("aceita ack do mesmo instante em outro formato", async () => {
    broker.invoke.mockResolvedValue({
      action: "renewRole",
      userId: USER_ID,
      role: "moderator",
      roleRecordId: "role-record-1",
      expiresAt: "2027-01-15T09:00:00-03:00",
    });

    await expect(
      adminRolesService.renewRole({
        userId: USER_ID,
        role: "moderator",
        newExpiresAt: EXPIRES_AT,
      }),
    ).resolves.toBe(true);
  });

  it("rejeita nova expiracao invalida sem chamar o broker", async () => {
    await expect(
      adminRolesService.renewRole({
        userId: USER_ID,
        role: "moderator",
        newExpiresAt: "",
      }),
    ).rejects.toThrow(/newExpiresAt/i);
    expect(broker.invoke).not.toHaveBeenCalled();
  });
});

describe("dialogos de role em voo (onda 334)", () => {
  it("nao fecha enquanto a mutacao esta pendente", () => {
    expect(canCloseRoleMutationDialog(true)).toBe(false);
    expect(canCloseRoleMutationDialog(false)).toBe(true);
  });
});
