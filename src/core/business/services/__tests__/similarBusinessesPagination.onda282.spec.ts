import { beforeEach, describe, expect, it, vi } from "vitest";

type Payload = { data: unknown[] | null; error: unknown; count?: number | null };

const state = vi.hoisted(() => ({
  payloads: [] as Payload[],
  calls: [] as Array<[string, ...unknown[]]>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      state.calls.push(["from", table]);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "neq", "in", "or", "order", "limit", "gt"]) {
        builder[method] = (...args: unknown[]) => {
          state.calls.push([method, ...args]);
          return builder;
        };
      }
      builder.then = (
        resolve: (value: Payload) => unknown,
        reject?: (reason: unknown) => unknown,
      ) =>
        Promise.resolve(
          state.payloads.shift() ?? { data: [], error: null, count: 0 },
        ).then(resolve, reject);
      return builder;
    },
  },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn(async () => []) },
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({ profileService: {} }));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import {
  getSimilarBusinesses,
  getSimilarBusinessesPage,
} from "../business.queries";

function row(profileId: string) {
  return {
    profile_id: profileId,
    business_name: `Empresa ${profileId}`,
    category: "padaria",
    slug: profileId,
    is_verified: false,
    is_premium: false,
  };
}

describe("getSimilarBusinessesPage (onda282)", () => {
  beforeEach(() => {
    state.payloads = [];
    state.calls = [];
  });

  it("além do teto: pageSize+1, total exact, ordem estável e cursor", async () => {
    state.payloads = [
      { data: [row("b1"), row("b2"), row("b3"), row("b4")], error: null, count: 11 },
    ];
    const page = await getSimilarBusinessesPage("self", "padaria", { limit: 3 });
    expect(page.items.map((i) => i.id)).toEqual(["b1", "b2", "b3"]);
    expect(page.total).toBe(11);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBe("b3");
    expect(state.calls).toContainEqual(["neq", "profile_id", "self"]);
    expect(state.calls).toContainEqual(["order", "profile_id", { ascending: true }]);
    expect(state.calls).toContainEqual(["limit", 4]);
  });

  it("cursor vira gt(profile_id) e última página fecha", async () => {
    state.payloads = [{ data: [row("b4")], error: null, count: 1 }];
    const page = await getSimilarBusinessesPage("self", "padaria", {
      limit: 3,
      cursor: "b3",
    });
    expect(page.items.map((i) => i.id)).toEqual(["b4"]);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
    expect(state.calls).toContainEqual(["gt", "profile_id", "b3"]);
  });

  it("erro LANÇA (erro ≠ vazio), inclusive no getSimilarBusinesses legado", async () => {
    state.payloads = [{ data: null, error: { message: "boom" }, count: null }];
    await expect(getSimilarBusinessesPage("self", "padaria")).rejects.toEqual({
      message: "boom",
    });
    state.payloads = [{ data: null, error: { message: "boom" }, count: null }];
    await expect(getSimilarBusinesses("self", "padaria")).rejects.toEqual({
      message: "boom",
    });

    state.payloads = [{ data: [], error: null, count: 0 }];
    const empty = await getSimilarBusinessesPage("self", "padaria");
    expect(empty).toEqual({ items: [], total: 0, nextCursor: null, hasMore: false });
  });

  it("cursor inválido é recusado antes da query", async () => {
    await expect(
      getSimilarBusinessesPage("self", "padaria", { cursor: "b3),or(x" }),
    ).rejects.toThrow("Cursor de empresas relacionadas inválido");
    expect(state.calls).toEqual([]);
  });
});
