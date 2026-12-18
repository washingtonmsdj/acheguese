import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { LocationHierarchyReadService } from "../LocationHierarchyReadService";
import { resolveLocationDescendants } from "../../utils/resolveLocationDescendants";

describe("LocationHierarchyReadService.getDescendantIds (onda 293B)", () => {
  beforeEach(() => mocks.rpc.mockReset());

  it("returns the descendant ids from a valid RPC payload", async () => {
    mocks.rpc.mockResolvedValue({ data: ["loc-1", "loc-2"], error: null });
    await expect(
      LocationHierarchyReadService.getDescendantIds("loc-1"),
    ).resolves.toEqual(["loc-1", "loc-2"]);
  });

  it("throws on RPC error instead of returning an empty territory", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error("rls denied") });
    await expect(
      LocationHierarchyReadService.getDescendantIds("loc-1"),
    ).rejects.toThrow("rls denied");
  });

  it("throws when data is null without error (erro != vazio)", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(
      LocationHierarchyReadService.getDescendantIds("loc-1"),
    ).rejects.toThrow(/resposta inválida/i);
  });

  it("throws when data is not an array of non-empty ids", async () => {
    mocks.rpc.mockResolvedValue({ data: ["loc-1", ""], error: null });
    await expect(
      LocationHierarchyReadService.getDescendantIds("loc-1"),
    ).rejects.toThrow(/resposta inválida/i);
    mocks.rpc.mockResolvedValue({ data: "loc-1", error: null });
    await expect(
      LocationHierarchyReadService.getDescendantIds("loc-1"),
    ).rejects.toThrow(/resposta inválida/i);
  });

  it("rejects an empty location id without calling the RPC", async () => {
    await expect(
      LocationHierarchyReadService.getDescendantIds("  "),
    ).rejects.toThrow(/location_id/i);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("resolveLocationDescendants (onda 293B)", () => {
  beforeEach(() => mocks.rpc.mockReset());

  it("expands a location filter to its descendant group", async () => {
    mocks.rpc.mockResolvedValue({ data: ["loc-1", "loc-2"], error: null });
    await expect(
      resolveLocationDescendants({ scope: "location", location_id: "loc-1" }),
    ).resolves.toEqual({ scope: "group", location_ids: ["loc-1", "loc-2"] });
  });

  it("propagates expansion failure instead of silently narrowing to exact match", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error("network down") });
    await expect(
      resolveLocationDescendants({ scope: "location", location_id: "loc-1" }),
    ).rejects.toThrow("network down");
  });

  it("keeps exact match only for a genuinely empty descendant list", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    await expect(
      resolveLocationDescendants({ scope: "location", location_id: "loc-1" }),
    ).resolves.toEqual({ scope: "location", location_id: "loc-1" });
  });

  it("passes non-location filters through untouched", async () => {
    await expect(resolveLocationDescendants({ scope: "none" })).resolves.toEqual({
      scope: "none",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
