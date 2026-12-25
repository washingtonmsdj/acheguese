import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, getGroupMembers, getGroupMessageById } = vi.hoisted(() => ({
  rpc: vi.fn(),
  getGroupMembers: vi.fn(),
  getGroupMessageById: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({ supabase: { rpc } }));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("./SocialGroupInteractionsService", () => ({
  SocialGroupInteractionsService: { getGroupMembers, getGroupMessageById },
}));

import { GroupService } from "./GroupService";

describe("GroupService — erro de leitura ≠ vazio/inexistente (onda 318B)", () => {
  beforeEach(() => {
    rpc.mockReset();
    getGroupMembers.mockReset();
    getGroupMessageById.mockReset();
  });

  it("getGroupById propaga erro da RPC em vez de null (não é 404)", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(GroupService.getGroupById("g1")).rejects.toMatchObject({
      message: "boom",
    });
  });

  it("getGroupById devolve null só quando a RPC responde sem grupo", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(GroupService.getGroupById("g1")).resolves.toBeNull();
  });

  it("getGroupMembers propaga erro em vez de [] (não afirma grupo vazio)", async () => {
    getGroupMembers.mockRejectedValue(new Error("rls"));
    await expect(GroupService.getGroupMembers("g1")).rejects.toThrow("rls");
  });

  it("getGroupMessageById propaga erro em vez de null", async () => {
    getGroupMessageById.mockRejectedValue(new Error("rede"));
    await expect(GroupService.getGroupMessageById("m1")).rejects.toThrow("rede");
  });

  it("sucesso vazio continua vazio", async () => {
    getGroupMembers.mockResolvedValue([]);
    await expect(GroupService.getGroupMembers("g1")).resolves.toEqual([]);
    getGroupMessageById.mockResolvedValue(null);
    await expect(GroupService.getGroupMessageById("m1")).resolves.toBeNull();
  });
});
