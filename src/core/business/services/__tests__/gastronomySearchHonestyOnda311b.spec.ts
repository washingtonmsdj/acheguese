import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({ supabase: { from: mocks.from } }));
vi.mock("../BusinessService", () => ({ BusinessService: { toBusinessReadModel: vi.fn() } }));
vi.mock("@/core/location/utils", () => ({ applyTerritoryFilter: vi.fn((q: unknown) => q) }));
vi.mock("@/core/location/utils/resolveLocationDescendants", () => ({
  resolveLocationDescendants: vi.fn(async (f: unknown) => f),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn(async () => []) },
}));
vi.mock("@/shared/utils/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));

import { getGastronomyBusinesses } from "../gastronomy.queries";

function createQuery(table: string) {
  const query: Record<string, unknown> = {};
  for (const key of ["select", "eq", "in", "or", "order", "range"]) {
    query[key] = vi.fn(() => query);
  }
  query.then = (
    resolve: (v: { data: unknown[]; error: null }) => unknown,
    reject?: (e: unknown) => unknown,
  ) =>
    Promise.resolve({
      data: table === "gastronomy_profiles" ? [{ business_id: "b1" }] : [],
      error: null,
    }).then(resolve, reject);
  return query as { or: ReturnType<typeof vi.fn> };
}

describe("busca gastronomia honesta (onda 311B)", () => {
  let queries: ReturnType<typeof createQuery>[];
  beforeEach(() => {
    vi.clearAllMocks();
    queries = [];
    mocks.from.mockImplementation((table: string) => {
      const q = createQuery(table);
      queries.push(q);
      return q;
    });
  });

  it("termo sem acento casa nome/descricao acentuados via variante SSOT", async () => {
    await getGastronomyBusinesses({ search: "feijoada" });
    const filters = queries.flatMap((q) => q.or.mock.calls.map((c) => c[0] as string));
    expect(filters).toHaveLength(1);
    expect(filters[0]).toContain("business_name.ilike.%feijoada%");
    expect(filters[0]).toContain("business_name.ilike.%f__j__d_%");
    expect(filters[0]).toContain("description.ilike.%f__j__d_%");
  });

  it("termo acentuado tambem casa forma sem acento", async () => {
    await getGastronomyBusinesses({ search: "feijão" });
    const filters = queries.flatMap((q) => q.or.mock.calls.map((c) => c[0] as string));
    expect(filters[0]).toContain("business_name.ilike.%f__j__%");
  });

  it("termo impesquisavel falha fechado sem consultar (nunca lista tudo)", async () => {
    await expect(getGastronomyBusinesses({ search: "%%%" })).resolves.toEqual([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("sem termo / so espacos mantem listagem sem filtro de texto", async () => {
    await getGastronomyBusinesses({});
    await getGastronomyBusinesses({ search: "   " });
    expect(mocks.from).toHaveBeenCalled();
    for (const q of queries) expect(q.or).not.toHaveBeenCalled();
  });
});
