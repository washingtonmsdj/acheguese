import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 295A — vitrine gastronomia: `getPublicFoodItems` derivava
 * `menuIds` de `item.menu_id`, campo inexistente em `menu_items`
 * (vinculo real: `item.category_id -> menu_categories.menu_id`).
 * Resultado: `menuMap` sempre vazio, todo item descartado e a
 * vitrine retornava `[]` mesmo com pratos disponiveis. As leituras
 * de categorias/menus tambem ignoravam `error` (erro = vazio falso).
 */
const mocks = vi.hoisted(() => ({
  rows: new Map<string, Array<Record<string, unknown>>>(),
  // Falha seletiva: tabela + coluna do filtro `in` da leitura alvo.
  failIn: null as { table: string; column: string } | null,
  business: null as Record<string, unknown> | null,
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const inFilters: Array<{ column: string; values: unknown[] }> = [];
      const eqFilters: Array<{ column: string; value: unknown }> = [];
      const result = () => {
        if (
          mocks.failIn &&
          mocks.failIn.table === table &&
          inFilters.some((filter) => filter.column === mocks.failIn?.column)
        ) {
          return Promise.resolve({
            data: null,
            error: { message: `${table} read failed` },
          });
        }
        let data = [...(mocks.rows.get(table) ?? [])];
        for (const filter of inFilters) {
          data = data.filter((row) => filter.values.includes(row[filter.column]));
        }
        for (const filter of eqFilters) {
          data = data.filter((row) => row[filter.column] === filter.value);
        }
        return Promise.resolve({ data, error: null });
      };
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "order", "limit", "not", "lte", "gte", "or", "range"]) {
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
      builder.maybeSingle = () =>
        result().then(({ data, error }) => ({
          data: Array.isArray(data) ? (data[0] ?? null) : data,
          error,
        }));
      builder.then = (
        onFulfilled: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => result().then(onFulfilled, onRejected);
      return builder;
    },
  },
}));
vi.mock("@/core/business/services/OpeningHoursService", () => ({
  OpeningHoursService: { calculateStatus: () => ({ is_open: true }) },
}));
vi.mock("@/shared/utils/sqlSanitization", () => ({
  sanitizeForILike: (value: string) => value,
  buildSafeOrILikeFilters: () => [],
}));
vi.mock("@/shared/validation", () => ({
  isValidId: (value: unknown) => typeof value === "string" && value.length > 0,
  sanitizeSearchQuery: (value: string) => value,
}));
vi.mock("../gastronomy.queries", () => ({
  getGastronomyBusiness: vi.fn(async () => mocks.business),
  getGastronomyBusinesses: vi.fn(async () => []),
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

import { getPublicFoodItems } from "../menu.queries";

function seed() {
  mocks.business = {
    business_data_id: "biz-1",
    profile_id: "profile-1",
    name: "Restaurante Teste",
    slug: "restaurante-teste",
    rating: 4.8,
    geographic_path: "ba/salvador",
    location: { name: "Centro" },
    address: { latitude: -12.97, longitude: -38.5 },
    horario_funcionamento: null,
    gastronomy_profile: {
      cuisine_type: "baiana",
      delivery_enabled: true,
      takeout_enabled: true,
      delivery_time_min: 20,
      delivery_time_max: 40,
      delivery_fee: 5,
    },
  };
  mocks.rows.set("menus", [
    { id: "menu-1", business_id: "biz-1", is_active: true, display_order: 1 },
  ]);
  mocks.rows.set("menu_categories", [
    {
      id: "cat-1",
      menu_id: "menu-1",
      name: "Pratos",
      is_available: true,
      display_order: 1,
    },
  ]);
  // menu_items NAO tem menu_id: so category_id (schema real).
  mocks.rows.set("menu_items", [
    {
      id: "item-1",
      category_id: "cat-1",
      name: "Acaraje",
      description: "Com vatapa",
      base_price: 25,
      image_url: null,
      is_available: true,
      is_featured: true,
      is_vegetarian: false,
      is_vegan: false,
      is_spicy: true,
      is_gluten_free: false,
      display_order: 1,
      metadata: {},
    },
  ]);
  mocks.rows.set("menu_item_variants", []);
  mocks.rows.set("menu_item_addons", []);
}

describe("getPublicFoodItems (onda 295A)", () => {
  beforeEach(() => {
    mocks.rows.clear();
    mocks.failIn = null;
    mocks.business = null;
    seed();
  });

  it("retorna o item resolvendo o menu via categoria (sem item.menu_id)", async () => {
    const items = await getPublicFoodItems({ businessId: "biz-1" });

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "item-1",
      menu_id: "menu-1",
      category_id: "cat-1",
      category: "Pratos",
      name: "Acaraje",
      price: 25,
    });
  });

  it("erro na leitura de categorias propaga (erro != vitrine vazia)", async () => {
    // Leitura final de categorias: .in('id', categoryIds).
    mocks.failIn = { table: "menu_categories", column: "id" };

    await expect(getPublicFoodItems({ businessId: "biz-1" })).rejects.toThrow(
      /menu_categories read failed/,
    );
  });

  it("erro na leitura de menus propaga (erro != vitrine vazia)", async () => {
    // Leitura final de menus: .in('id', menuIds derivados das categorias).
    mocks.failIn = { table: "menus", column: "id" };

    await expect(getPublicFoodItems({ businessId: "biz-1" })).rejects.toThrow(
      /menus read failed/,
    );
  });
});
