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
      ) => Promise.resolve(state.payloads.shift() ?? { data: [], error: null, count: 0 }).then(resolve, reject);
      return builder;
    },
  },
}));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
  LocationHierarchyReadService: { getDescendantIds: vi.fn(async () => []) },
}));
vi.mock("@/core/location/services/LocationService", () => ({
  LocationService: class {
    async getLocationById() {
      throw new Error("not used");
    }
  },
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import { getRelatedClassifiedsPage } from "../classifieds.queries";

function row(id: string, createdAt: string) {
  return {
    id,
    title: `Anúncio ${id}`,
    description: "",
    price: 10,
    category: "moveis",
    condition: "usado",
    photos: [],
    seller_id: "seller-1",
    location_id: "loc-1",
    territory: {
      id: "loc-1",
      name: "Bairro",
      slug: "bairro",
      type: "district",
      parent_id: "city-1",
      geographic_path: "/br/ba/salvador/bairro",
    },
    status: "active",
    is_active: true,
    is_featured: false,
    latitude: null,
    longitude: null,
    created_at: createdAt,
    updated_at: createdAt,
  };
}

describe("getRelatedClassifiedsPage (onda282)", () => {
  beforeEach(() => {
    state.payloads = [];
    state.calls = [];
  });

  it("além do teto: pageSize+1, total exact, cursor do último visível, exclui o próprio", async () => {
    state.payloads = [
      {
        data: [
          row("a1", "2026-12-17T10:00:00Z"),
          row("a2", "2026-12-17T09:00:00Z"),
          row("a3", "2026-12-17T08:00:00Z"),
        ],
        error: null,
        count: 9,
      },
    ];
    const page = await getRelatedClassifiedsPage({
      category: "moveis",
      excludeId: "self",
      limit: 2,
    });
    expect(page.items.map((i) => i.id)).toEqual(["a1", "a2"]);
    expect(page.total).toBe(9);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toEqual({ createdAt: "2026-12-17T09:00:00Z", id: "a2" });
    expect(state.calls).toContainEqual(["neq", "id", "self"]);
    expect(state.calls).toContainEqual(["eq", "category", "moveis"]);
    expect(state.calls).toContainEqual(["limit", 3]);
    expect(
      state.calls.some(
        ([m, , opts]) =>
          m === "select" &&
          typeof opts === "object" &&
          opts !== null &&
          (opts as { count?: string }).count === "exact",
      ),
    ).toBe(true);
  });

  it("cursor vira filtro keyset (created_at,id) e última página fecha", async () => {
    state.payloads = [{ data: [row("a3", "2026-12-17T08:00:00Z")], error: null, count: 1 }];
    const page = await getRelatedClassifiedsPage({
      category: "moveis",
      excludeId: "self",
      limit: 2,
      cursor: { createdAt: "2026-12-17T09:00:00Z", id: "a2" },
    });
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
    expect(state.calls).toContainEqual([
      "or",
      "created_at.lt.2026-12-17T09:00:00Z,and(created_at.eq.2026-12-17T09:00:00Z,id.lt.a2)",
    ]);
  });

  it("erro de leitura LANÇA (erro ≠ vazio) e vazio legítimo é total 0", async () => {
    state.payloads = [{ data: null, error: { message: "boom" }, count: null }];
    await expect(
      getRelatedClassifiedsPage({ category: "moveis" }),
    ).rejects.toEqual({ message: "boom" });

    state.payloads = [{ data: [], error: null, count: 0 }];
    const empty = await getRelatedClassifiedsPage({ category: "moveis" });
    expect(empty).toEqual({ items: [], total: 0, nextCursor: null, hasMore: false });
  });

  it("cursor inválido (injeção no or) é recusado antes da query", async () => {
    await expect(
      getRelatedClassifiedsPage({
        category: "moveis",
        cursor: { createdAt: "2026-12-17T09:00:00Z),or(id.gt.0", id: "a2" },
      }),
    ).rejects.toThrow("Cursor de anúncios relacionados inválido");
    expect(state.calls).toEqual([]);
  });

  it("sem categoria: vazio honesto sem query", async () => {
    const page = await getRelatedClassifiedsPage({ category: null });
    expect(page.total).toBe(0);
    expect(state.calls).toEqual([]);
  });
});
