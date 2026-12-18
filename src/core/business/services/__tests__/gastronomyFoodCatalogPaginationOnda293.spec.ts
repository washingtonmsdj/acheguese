import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 293A — vitrine gastronomia: catalogo publico de pratos sem
 * paginacao exaustiva (residual 292A). Menus, categorias e itens
 * eram lidos com `.in()` unico, sem `.range()`: o PostgREST corta
 * em 1.000 linhas e o excedente sumia da vitrine em silencio —
 * prato existente nao aparecia nem na busca.
 */
const mocks = vi.hoisted(() => ({
  rows: new Map<string, Array<Record<string, unknown>>>(),
  rangeCalls: [] as Array<{ table: string; from: number; to: number }>,
  failPage: null as { table: string; from: number } | null,
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const inFilters: Array<{ column: string; values: unknown[] }> = [];
      const eqFilters: Array<{ column: string; value: unknown }> = [];
      let range: { from: number; to: number } | null = null;
      const result = () => {
        if (
          mocks.failPage &&
          mocks.failPage.table === table &&
          range &&
          range.from === mocks.failPage.from
        ) {
          return Promise.resolve({
            data: null,
            error: { message: "page failed" },
          });
        }
        let data = [...(mocks.rows.get(table) ?? [])];
        // Filtros so sao aplicados nas tabelas do catalogo; as demais
        // (lojas/perfis) devolvem a semente como no mock da onda 292A.
        if (["menus", "menu_categories", "menu_items"].includes(table)) {
          for (const filter of inFilters) {
            data = data.filter((row) => filter.values.includes(row[filter.column]));
          }
          for (const filter of eqFilters) {
            data = data.filter((row) => row[filter.column] === filter.value);
          }
        }
        // Teto PostgREST: sem range, no maximo 1.000 linhas.
        data = range ? data.slice(range.from, range.to + 1) : data.slice(0, 1000);
        return Promise.resolve({ data, error: null });
      };
      const builder: Record<string, unknown> = {};
      for (const method of [
        "select", "order", "limit", "not", "lte", "gte", "or", "is",
        "ilike", "neq", "contains", "match", "filter", "lt", "gt",
      ]) {
        builder[method] = () => builder;
      }
      builder.in = (column: string, values: unknown[]) => {
        inFilters.push({ column, values });
        return builder;
      };
      builder.eq = (column: string, value: unknown) => {
        eqFilters.push({ column, value });
        return builder;
      };
      builder.range = (from: number, to: number) => {
        range = { from, to };
        mocks.rangeCalls.push({ table, from, to });
        return builder;
      };
      builder.maybeSingle = result;
      builder.then = (
        onFulfilled: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => result().then(onFulfilled, onRejected);
      return builder;
    },
  },
}));
vi.mock("../BusinessService", () => ({
  BusinessService: {
    toBusinessReadModel: (row: Record<string, unknown>) => ({
      ...row,
      name: row.business_name,
    }),
    getBusinessDataIdByProfileId: vi.fn(async () => null),
  },
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: (query: unknown) => query,
}));
vi.mock("@/core/location/utils/resolveLocationDescendants", () => ({
  resolveLocationDescendants: vi.fn(async (filter: unknown) => filter),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn(async () => []) },
}));
vi.mock("@/core/business/services/OpeningHoursService", () => ({
  OpeningHoursService: { calculateStatus: () => ({ is_open: true }) },
}));
vi.mock("../resolveGastronomyBusinessId", () => ({
  resolveGastronomyBusinessId: vi.fn(async (id: string) => id),
}));
vi.mock("../couponDiscount", () => ({
  isMenuPromotionDiscountValid: vi.fn(() => true),
}));
vi.mock("../menuPromotionApplicable", () => ({
  mapMenuPromotionRow: vi.fn(() => null),
}));
vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: vi.fn(() => null),
}));
vi.mock("../../dataProvenance", () => ({
  menuItemProvenanceVerdict: vi.fn(() => "verified"),
}));

import { getPublicFoodCatalog } from "../menu.queries";

const territoryFilter = { scope: "none" } as never;
const TOTAL = 1005;

function seedCatalogoAcimaDoTeto() {
  mocks.rows.set("gastronomy_profiles", [
    {
      business_id: "biz-1",
      id: "gp-1",
      status: "active",
      cuisine_type: "saudavel",
      price_range: "$$",
      delivery_enabled: true,
      takeout_enabled: true,
    },
  ]);
  mocks.rows.set("business_data", [
    {
      id: "biz-1",
      profile_id: "prof-1",
      business_name: "Casa Verde",
      description: "Comida natural",
      slug: "casa-verde",
      geographic_path: "salvador",
      rating: 4.8,
    },
  ]);
  // 1.005 cadeias menu -> categoria -> item: cada nivel passa do teto.
  mocks.rows.set(
    "menus",
    Array.from({ length: TOTAL }, (_, i) => ({
      id: `menu-${i}`,
      business_id: "biz-1",
      is_active: true,
      display_order: i,
    })),
  );
  mocks.rows.set(
    "menu_categories",
    Array.from({ length: TOTAL }, (_, i) => ({
      id: `cat-${i}`,
      menu_id: `menu-${i}`,
      name: `Categoria ${i}`,
      is_available: true,
      display_order: i,
    })),
  );
  mocks.rows.set(
    "menu_items",
    Array.from({ length: TOTAL }, (_, i) => ({
      id: `item-${i}`,
      category_id: `cat-${i}`,
      name: `Prato ${i}`,
      base_price: 10 + i,
      is_available: true,
      display_order: i,
      metadata: {},
    })),
  );
}

describe("paginacao exaustiva do catalogo publico (onda 293A)", () => {
  beforeEach(() => {
    mocks.rows.clear();
    mocks.rangeCalls.length = 0;
    mocks.failPage = null;
  });

  it("menus, categorias e itens alem de 1.000 nao somem da vitrine", async () => {
    seedCatalogoAcimaDoTeto();
    const items = await getPublicFoodCatalog({ territoryFilter });
    expect(items).toHaveLength(TOTAL);
    expect(items.some((item) => item.id === `item-${TOTAL - 1}`)).toBe(true);
    for (const table of ["menus", "menu_categories", "menu_items"]) {
      const calls = mocks.rangeCalls.filter((call) => call.table === table);
      // Leitura exaustiva em lotes de ids (SSOT exhaustiveRead):
      // mais de uma faixa por tabela, comecando em 0.
      expect(calls.length).toBeGreaterThan(1);
      expect(calls[0]?.from).toBe(0);
    }
  });

  it("erro numa pagina posterior nao vira catalogo parcial disfarcado", async () => {
    seedCatalogoAcimaDoTeto();
    // Segunda pagina dos itens falha: nada de devolver os 1.000 primeiros.
    // Lotes de ids: a falha em qualquer faixa de itens propaga
    // (erro != catalogo parcial/vazio, onda289).
    mocks.failPage = { table: "menu_items", from: 0 };
    await expect(getPublicFoodCatalog({ territoryFilter })).rejects.toThrow(
      "page failed",
    );
  });
});
