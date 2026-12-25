import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 293A — catalogo/cardapio gastro sem truncamento silencioso.
 * O mock simula o PostgREST: sem .range() devolve no maximo 1000
 * linhas, sem erro. Antes, menus/categorias/itens/variantes alem do
 * teto sumiam do gestor e da vitrine como se nao existissem.
 */
type Row = Record<string, unknown>;

const mocks = vi.hoisted(() => ({
  tables: new Map<string, Row[]>(),
  failRange: null as null | ((table: string, from: number) => boolean),
  businesses: [] as Row[],
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const eqs: Array<[string, unknown]> = [];
      const ins: Array<[string, unknown[]]> = [];
      const orders: Array<[string, boolean]> = [];
      let range: [number, number] | null = null;
      let limit: number | null = null;
      let headCount = false;

      const run = () => {
        if (range && mocks.failRange?.(table, range[0])) {
          return { data: null, error: { message: "page boom" }, count: null };
        }
        let rows = [...(mocks.tables.get(table) ?? [])];
        for (const [column, value] of eqs) {
          rows = column.startsWith("__not_null__")
            ? rows.filter((row) => row[column.slice(12)] != null)
            : rows.filter((row) => row[column] === value);
        }
        for (const [column, values] of ins) {
          rows = rows.filter((row) => values.includes(row[column]));
        }
        rows.sort((a, b) => {
          for (const [column, ascending] of orders) {
            const left = a[column];
            const right = b[column];
            const cmp =
              typeof left === "number" && typeof right === "number"
                ? left - right
                : String(left ?? "").localeCompare(String(right ?? ""));
            if (cmp !== 0) return ascending ? cmp : -cmp;
          }
          return 0;
        });
        if (headCount) return { data: null, error: null, count: rows.length };
        // Teto do servidor: consulta sem faixa corta em 1000.
        const page = range
          ? rows.slice(range[0], range[1] + 1)
          : rows.slice(0, limit ?? 1000);
        return { data: page, error: null, count: null };
      };

      const builder: Record<string, unknown> = {};
      builder.select = (_columns?: string, options?: { head?: boolean }) => {
        headCount = Boolean(options?.head);
        return builder;
      };
      builder.eq = (column: string, value: unknown) => {
        eqs.push([column, value]);
        return builder;
      };
      builder.in = (column: string, values: unknown[]) => {
        ins.push([column, values]);
        return builder;
      };
      builder.order = (column: string, options?: { ascending?: boolean }) => {
        orders.push([column, options?.ascending !== false]);
        return builder;
      };
      builder.not = (column: string) => {
        eqs.push([`__not_null__${column}`, true]);
        return builder;
      };
      builder.lte = () => builder;
      builder.gte = () => builder;
      builder.or = () => builder;
      builder.range = (from: number, to: number) => {
        range = [from, to];
        return Promise.resolve(run());
      };
      builder.limit = (count: number) => {
        limit = count;
        return Promise.resolve(run());
      };
      builder.maybeSingle = () =>
        Promise.resolve({ data: run().data?.[0] ?? null, error: null });
      builder.then = (
        onFulfilled: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => Promise.resolve(run()).then(onFulfilled, onRejected);
      return builder;
    },
  },
}));
vi.mock("@/core/business/services/OpeningHoursService", () => ({
  OpeningHoursService: { calculateStatus: () => ({ is_open: true }) },
}));
vi.mock("../gastronomy.queries", () => ({
  getGastronomyBusiness: vi.fn(async () => mocks.businesses[0] ?? null),
  getGastronomyBusinesses: vi.fn(async () => mocks.businesses),
}));
vi.mock("../resolveGastronomyBusinessId", () => ({
  resolveGastronomyBusinessId: vi.fn(async (id: string) => id),
}));
vi.mock("../couponDiscount", () => ({
  isMenuPromotionDiscountValid: vi.fn(() => true),
}));
vi.mock("../menuPromotionApplicable", () => ({
  mapMenuPromotionRow: vi.fn((row: Row) => row),
}));
vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: vi.fn(() => null),
}));
vi.mock("../../dataProvenance", () => ({
  menuItemProvenanceVerdict: vi.fn(() => "verified"),
}));

import {
  getMenuCategories,
  getMenuItemsByCategory,
  getMenuItemVariants,
  getMenusByBusiness,
  getMenuUsageStats,
  getPublicFoodCatalog,
} from "../menu.queries";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const BUSINESS_ID = uuid(1);
const MENU_ID = uuid(2);
const CATEGORY_ID = uuid(3);

describe("cardapio exaustivo sem teto de 1000 (onda 293A)", () => {
  beforeEach(() => {
    mocks.tables.clear();
    mocks.failRange = null;
    mocks.businesses = [];
  });

  it("itens da categoria alem de 1000 chegam todos, em ordem total", async () => {
    const items = Array.from({ length: 2505 }, (_, i) => ({
      id: uuid(10000 + i),
      category_id: CATEGORY_ID,
      is_available: true,
      display_order: 0,
      name: `Item ${i}`,
      base_price: 10,
      metadata: {},
    })).reverse();
    mocks.tables.set("menu_items", items);
    mocks.tables.set("menu_item_variants", []);
    mocks.tables.set("menu_item_addons", []);

    const result = await getMenuItemsByCategory(CATEGORY_ID);
    expect(result).toHaveLength(2505);
    expect(result[0]?.id).toBe(uuid(10000));
    expect(result[2504]?.id).toBe(uuid(12504));
    expect(new Set(result.map((item) => item.id)).size).toBe(2505);
  });

  it("menus do negocio alem de 1000 nao somem; erro na 2a pagina nao vira parcial", async () => {
    mocks.tables.set(
      "menus",
      Array.from({ length: 1001 }, (_, i) => ({
        id: uuid(20000 + i),
        business_id: BUSINESS_ID,
        is_active: true,
        display_order: i,
      })),
    );
    await expect(getMenusByBusiness(BUSINESS_ID)).resolves.toHaveLength(1001);

    mocks.failRange = (table, from) => table === "menus" && from === 1000;
    await expect(getMenusByBusiness(BUSINESS_ID)).rejects.toThrow(/page boom/);
  });

  it("categorias e variantes alem de 1000 chegam completas", async () => {
    mocks.tables.set(
      "menu_categories",
      Array.from({ length: 1001 }, (_, i) => ({
        id: uuid(30000 + i),
        menu_id: MENU_ID,
        is_available: true,
        display_order: 0,
        name: `Cat ${i}`,
      })),
    );
    const itemId = uuid(40000);
    mocks.tables.set(
      "menu_item_variants",
      Array.from({ length: 1001 }, (_, i) => ({
        id: uuid(50000 + i),
        item_id: itemId,
        is_available: true,
        display_order: 0,
      })),
    );
    await expect(getMenuCategories(MENU_ID)).resolves.toHaveLength(1001);
    await expect(getMenuItemVariants(itemId)).resolves.toHaveLength(1001);
  });

  it("vitrine: catalogo territorial alem de 1000 itens nao trunca", async () => {
    mocks.businesses = [
      {
        business_data_id: BUSINESS_ID,
        profile_id: uuid(9),
        name: "Casa Verde",
        slug: "casa-verde",
        geographic_path: "salvador",
        rating: 4.8,
        location: { name: "Centro" },
        address: {},
        horario_funcionamento: null,
        gastronomy_profile: {
          cuisine_type: "saudavel",
          delivery_enabled: true,
          takeout_enabled: true,
          delivery_time_min: 20,
          delivery_time_max: 40,
          delivery_fee: 5,
        },
      },
    ];
    mocks.tables.set("menus", [
      { id: MENU_ID, business_id: BUSINESS_ID, is_active: true, display_order: 0 },
    ]);
    mocks.tables.set("menu_categories", [
      { id: CATEGORY_ID, menu_id: MENU_ID, is_available: true, display_order: 0, name: "Pratos" },
    ]);
    mocks.tables.set(
      "menu_items",
      Array.from({ length: 1500 }, (_, i) => ({
        id: uuid(60000 + i),
        category_id: CATEGORY_ID,
        is_available: true,
        display_order: 0,
        name: `Prato ${i}`,
        base_price: 10,
        metadata: {},
      })),
    );

    const items = await getPublicFoodCatalog({
      territoryFilter: { scope: "none" } as never,
      sortBy: "price_asc",
    });
    expect(items).toHaveLength(1500);
    expect(items[0]?.id).toBe(uuid(60000));
    expect(items[1499]?.id).toBe(uuid(61499));
  });

  it("uso do gestor conta itens de categorias alem do teto", async () => {
    mocks.tables.set("menus", [
      { id: MENU_ID, business_id: BUSINESS_ID, is_active: true, display_order: 0 },
    ]);
    const categories = Array.from({ length: 1001 }, (_, i) => ({
      id: uuid(70000 + i),
      menu_id: MENU_ID,
    }));
    mocks.tables.set("menu_categories", categories);
    mocks.tables.set("menu_items", [
      { id: uuid(80001), category_id: uuid(71000), is_available: true, image_url: "x" },
      { id: uuid(80002), category_id: uuid(71000), is_available: true, image_url: null },
    ]);
    mocks.tables.set("menu_promotions", []);

    await expect(getMenuUsageStats(BUSINESS_ID)).resolves.toEqual({
      currentMenuItems: 2,
      currentImages: 1,
      currentPromotions: 0,
    });
  });
});
