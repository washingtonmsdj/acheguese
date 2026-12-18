import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc },
}));

import { activeBanReader } from "./ActiveBanReader";

describe("ActiveBanReader ack (onda 316A)", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it.each([true, false])("accepts explicit boolean ack %s", async (data) => {
    rpc.mockResolvedValue({ data, error: null });
    await expect(activeBanReader.readCurrent()).resolves.toBe(data);
    expect(rpc).toHaveBeenCalledWith("has_current_active_ban");
  });

  it.each([null, undefined, "true", "false", 1, 0, {}, [], [true]])(
    "rejects malformed ack %j instead of treating user as unbanned",
    async (data) => {
      rpc.mockResolvedValue({ data, error: null });
      await expect(activeBanReader.readCurrent()).rejects.toThrow(
        "Invalid active ban response",
      );
    },
  );

  it("propagates RPC error even when data looks unbanned", async () => {
    const error = new Error("authorization unavailable");
    rpc.mockResolvedValue({ data: false, error });
    await expect(activeBanReader.readCurrent()).rejects.toBe(error);
  });
});
