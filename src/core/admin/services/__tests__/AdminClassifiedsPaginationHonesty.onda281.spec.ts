import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 281 (resíduo onda 280): agregações da fila de anúncios admin
// (getStats/getCategoryCoverage/getSellerCoverage/getPolicySummary)
// faziam select sem range — truncadas em silêncio pelo teto do
// PostgREST (1000 linhas), totais mentiam acima do teto. E
// getAllClassifieds convertia count ausente em total 0.
// Contrato novo: leitura exaustiva paginada até esgotar; count
// ausente lança; página/limite saneados.
//
// O fake emula o teto: sem range devolve no máximo 1000 linhas.

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  countOverride: undefined as number | null | undefined,
  ranges: [] as Array<[string, number, number]>,
}));

const POSTGREST_CAP = 1000;

class FakeBuilder
  implements PromiseLike<{ data: Row[]; error: null; count: number | null }>
{
  private filters: Array<(row: Row) => boolean> = [];
  private rangeBounds: [number, number] | null = null;
  private wantsCount = false;

  constructor(private table: string) {}

  select(_columns?: string, options?: { count?: string; head?: boolean }) {
    if (options?.count === "exact") this.wantsCount = true;
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  not(column: string, _op: string, _value: unknown) {
    this.filters.push((row) => row[column] !== null && row[column] !== undefined);
    return this;
  }
  ilike(column: string, pattern: string) {
    const needle = pattern.replace(/%/g, "").toLowerCase();
    this.filters.push((row) =>
      String(row[column] ?? "").toLowerCase().includes(needle),
    );
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    this.rangeBounds = [from, to];
    store.ranges.push([this.table, from, to]);
    return this;
  }
  then<TResult1 = { data: Row[]; error: null; count: number | null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[]; error: null; count: number | null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    const all = (store.tables[this.table] ?? []).filter((row) =>
      this.filters.every((f) => f(row)),
    );
    const data = this.rangeBounds
      ? all.slice(this.rangeBounds[0], this.rangeBounds[1] + 1)
      : all.slice(0, POSTGREST_CAP);
    const count = this.wantsCount
      ? store.countOverride !== undefined
        ? store.countOverride
        : all.length
      : null;
    return Promise.resolve({ data, error: null, count }).then(
      onfulfilled,
      onrejected,
    );
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => new FakeBuilder(table) },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getAccessibleProfilesByIds: vi.fn(async () => []) },
}));

import { adminClassifiedsService } from "../AdminClassifiedsService";

function seedClassifieds(total: number) {
  store.tables.classifieds = Array.from({ length: total }, (_, i) => ({
    id: `ad-${String(i).padStart(5, "0")}`,
    title: `Anuncio ${i}`,
    category: "moveis",
    category_id: "cat-1",
    subcategory_id: "sub-1",
    location_id: "loc-1",
    public_id: `pub-${i}`,
    slug: `anuncio-${i}`,
    seller_id: `seller-${i % 7}`,
    status: i % 2 === 0 ? "active" : "pending",
    created_at: "2026-12-17T00:00:00.000Z",
  }));
}

describe("AdminClassifiedsService — paginação/total honesto (onda 281)", () => {
  beforeEach(() => {
    store.tables = {};
    store.countOverride = undefined;
    store.ranges = [];
  });

  it("getStats conta além do teto de 1000 (paginando até esgotar)", async () => {
    seedClassifieds(2500);
    const stats = await adminClassifiedsService.getStats();
    expect(stats.total).toBe(2500);
    expect(stats.active).toBe(1250);
    expect(stats.pending).toBe(1250);
    expect(store.ranges.filter(([t]) => t === "classifieds").length).toBe(3);
  });

  it("getPolicySummary e getSellerCoverage não truncam no teto", async () => {
    seedClassifieds(2100);
    const policy = await adminClassifiedsService.getPolicySummary();
    expect(policy.totalClassifieds).toBe(2100);
    const sellers = await adminClassifiedsService.getSellerCoverage({ limit: 30 });
    expect(sellers.totalSellers).toBe(7);
    expect(
      sellers.sellers.reduce((sum, s) => sum + s.totalAds, 0),
    ).toBe(2100);
  });

  it("getCategoryCoverage conta anúncios além do teto", async () => {
    seedClassifieds(1500);
    store.tables.classified_categories = [
      { id: "cat-1", name: "Moveis", slug: "moveis", is_active: true },
    ];
    store.tables.classified_subcategories = [
      { id: "sub-1", category_id: "cat-1", is_active: true },
    ];
    const coverage = await adminClassifiedsService.getCategoryCoverage();
    expect(coverage.categories[0].classifieds).toBe(1500);
    expect(coverage.unclassifiedAds).toBe(0);
  });

  it("getAllClassifieds devolve total/totalPages reais da página", async () => {
    seedClassifieds(55);
    const page2 = await adminClassifiedsService.getAllClassifieds({
      page: 2,
      limit: 20,
    });
    expect(page2.total).toBe(55);
    expect(page2.totalPages).toBe(3);
    expect(page2.data).toHaveLength(20);
    const page3 = await adminClassifiedsService.getAllClassifieds({
      page: 3,
      limit: 20,
    });
    expect(page3.data).toHaveLength(15);
  });

  it("getAllClassifieds lança quando count exato vem ausente (não total 0)", async () => {
    seedClassifieds(10);
    store.countOverride = null;
    await expect(
      adminClassifiedsService.getAllClassifieds({ page: 1, limit: 20 }),
    ).rejects.toThrow(/Total de classificados indisponivel/);
  });

  it("getAllClassifieds saneia página/limite fora da faixa", async () => {
    seedClassifieds(150);
    const result = await adminClassifiedsService.getAllClassifieds({
      page: 0,
      limit: 5000,
    });
    expect(result.page).toBe(1);
    expect(result.data).toHaveLength(100);
    expect(result.totalPages).toBe(2);
  });
});
