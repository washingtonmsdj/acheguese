import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  errors: {} as Record<string, { message: string; code?: string }>,
  nullData: new Set<string>(),
  dropCount: new Set<string>(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const filters: Array<(row: Row) => boolean> = [];
      const orders: Array<{ col: string; asc: boolean }> = [];
      let range: [number, number] | null = null;
      let head = false;
      let wantCount = false;
      const b: Record<string, unknown> = {};
      b.select = (_cols?: string, opts?: { count?: string; head?: boolean }) => {
        wantCount = opts?.count === "exact";
        head = Boolean(opts?.head);
        return b;
      };
      b.eq = (col: string, v: unknown) => { filters.push((r) => r[col] === v); return b; };
      b.in = (col: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[col])); return b; };
      b.ilike = (col: string, pat: string) => {
        const needle = pat.replace(/%/g, "").toLowerCase();
        filters.push((r) => String(r[col] ?? "").toLowerCase().includes(needle));
        return b;
      };
      b.order = (col: string, opts?: { ascending: boolean }) => {
        orders.push({ col, asc: opts?.ascending !== false });
        return b;
      };
      b.range = (from: number, to: number) => { range = [from, to]; return b; };
      b.update = () => b;
      b.delete = () => b;
      b.single = async () => {
        if (state.errors[table]) return { data: null, error: state.errors[table] };
        const rows = (state.tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        return rows[0]
          ? { data: rows[0], error: null }
          : { data: null, error: { message: "not found", code: "PGRST116" } };
      };
      b.then = (resolve: (v: unknown) => unknown) => {
        if (state.errors[table]) return Promise.resolve({ data: null, error: state.errors[table], count: null }).then(resolve);
        let rows = (state.tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        const count = wantCount && !state.dropCount.has(table) ? rows.length : null;
        for (const { col, asc } of [...orders].reverse()) {
          rows = [...rows].sort((a, c) => {
            const cmp = String(a[col] ?? "").localeCompare(String(c[col] ?? ""));
            return asc ? cmp : -cmp;
          });
        }
        if (range) rows = rows.slice(range[0], range[1] + 1);
        // PostgREST sem range corta em 1000
        else rows = rows.slice(0, 1000);
        return Promise.resolve({
          data: head ? null : state.nullData.has(table) ? null : rows,
          error: null,
          count,
        }).then(resolve);
      };
      return b;
    },
  },
}));
vi.mock("@/shared/utils/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { adminGastronomyService } from "../AdminGastronomyService";

const profile = (i: number, extra: Row = {}): Row => ({
  id: `p${String(i).padStart(5, "0")}`,
  business_id: `b${i}`,
  status: i % 2 ? "active" : "inactive",
  cuisine_type: "pizza",
  price_range: "$$",
  delivery_enabled: i % 3 === 0,
  created_at: "2026-01-01T00:00:00Z",
  business: { id: `b${i}`, business_name: `Negocio ${i}`, slug: `n${i}`, category: "food" },
  ...extra,
});

beforeEach(() => {
  state.tables = {};
  state.errors = {};
  state.nullData = new Set();
  state.dropCount = new Set();
});

describe("AdminGastronomyService metricas honestas (onda 304)", () => {
  it("getStats exaustivo alem de 1000 e withMenu conta perfis distintos, nao menus", async () => {
    state.tables.gastronomy_profiles = Array.from({ length: 1500 }, (_, i) => profile(i));
    // 3 menus do mesmo negocio + 1 de outro: withMenu = 2 perfis, nao 4
    state.tables.menus = [
      { id: "m1", business_id: "b1" }, { id: "m2", business_id: "b1" },
      { id: "m3", business_id: "b1" }, { id: "m4", business_id: "b2" },
    ];
    const stats = await adminGastronomyService.getStats();
    expect(stats.total).toBe(1500);
    expect(stats.withMenu).toBe(2);
  });

  it("getStats: erro ou payload nulo lancam, nunca zero inventado", async () => {
    state.errors.gastronomy_profiles = { message: "boom" };
    await expect(adminGastronomyService.getStats()).rejects.toBeTruthy();
    state.errors = {};
    state.tables.gastronomy_profiles = [profile(1)];
    state.nullData.add("menus");
    await expect(adminGastronomyService.getStats()).rejects.toThrow(/sem dados/);
  });

  it("getMenuStats: erro/count ausente lancam; sem menus media e null", async () => {
    state.tables.menus = [];
    state.tables.menu_categories = [];
    state.tables.menu_items = [{ id: "i1", base_price: 10 }];
    const stats = await adminGastronomyService.getMenuStats();
    expect(stats.totalMenus).toBe(0);
    expect(stats.avgItemsPerMenu).toBeNull();
    expect(stats.avgPricePerItem).toBe(10);

    state.dropCount.add("menus");
    await expect(adminGastronomyService.getMenuStats()).rejects.toThrow(/contagem ausente/);
    state.dropCount.clear();
    state.errors.menu_categories = { message: "boom" };
    await expect(adminGastronomyService.getMenuStats()).rejects.toBeTruthy();
  });

  it("getMenuStats exaustivo em itens alem de 1000", async () => {
    state.tables.menus = [{ id: "m1" }];
    state.tables.menu_categories = [{ id: "c1" }];
    state.tables.menu_items = Array.from({ length: 1200 }, (_, i) => ({ id: `i${i}`, base_price: 20 }));
    const stats = await adminGastronomyService.getMenuStats();
    expect(stats.totalItems).toBe(1200);
    expect(stats.avgItemsPerMenu).toBe(1200);
  });

  it("integridade/ownership: erro lanca; cupons sem vinculo sao null, nao 0/0", async () => {
    state.tables.gastronomy_profiles = [profile(1)];
    state.tables.menus = [];
    state.tables.menu_categories = [];
    state.tables.menu_items = [];
    state.tables.promotions = [];
    state.tables.menu_promotions = [];
    const ownership = await adminGastronomyService.getPromotionOwnershipSummary();
    expect(ownership.gastronomyBusinesses).toBe(1);
    expect(ownership.couponsTotal).toBeNull();
    expect(ownership.couponsActive).toBeNull();

    state.errors.menu_items = { message: "boom" };
    await expect(adminGastronomyService.getIntegritySummary()).rejects.toBeTruthy();
    state.errors = { promotions: { message: "boom" } };
    await expect(adminGastronomyService.getPromotionOwnershipSummary()).rejects.toBeTruthy();
  });

  it("listas: count ausente/payload nulo/pagina invalida lancam; pagina vazia mantem totalPages", async () => {
    state.tables.gastronomy_profiles = [profile(1), profile(2)];
    const page2 = await adminGastronomyService.getAllProfiles({ page: 2, limit: 2 });
    expect(page2.data).toHaveLength(0);
    expect(page2.count).toBe(2);
    expect(page2.totalPages).toBe(1);

    await expect(adminGastronomyService.getAllProfiles({ page: 0 })).rejects.toThrow(/invalidos/);
    await expect(adminGastronomyService.getAllMenus({ limit: 0 })).rejects.toThrow(/invalidos/);
    state.dropCount.add("gastronomy_profiles");
    await expect(adminGastronomyService.getAllProfiles()).rejects.toThrow(/contagem ausente/);
  });

  it("enriquecimento com erro lanca em vez de contagem zero", async () => {
    state.tables.menus = [{
      id: "m1", business_id: "b1", name: "Menu", is_active: true,
      created_at: "2026-01-01T00:00:00Z",
    }];
    state.errors.menu_categories = { message: "boom" };
    await expect(adminGastronomyService.getAllMenus()).rejects.toBeTruthy();
  });

  it("pizza: erro que nao e 'nao encontrado' lanca; contagem com erro nao vira zero", async () => {
    state.errors.pizza_niche_configs = { message: "rls", code: "42501" };
    await expect(adminGastronomyService.getPizzaCatalogSummary("b1")).rejects.toBeTruthy();
    state.errors = {};
    state.tables.pizza_niche_configs = [{
      business_id: "b1", default_price_rule: "x", allow_half_half: true,
      allow_three_flavors: false, allow_four_flavors: false,
    }];
    state.tables.business_data = [{ id: "b1", business_name: "Pizzaria" }];
    state.errors.pizza_sizes = { message: "boom" };
    await expect(adminGastronomyService.getPizzaCatalogSummary("b1")).rejects.toBeTruthy();
  });
});
