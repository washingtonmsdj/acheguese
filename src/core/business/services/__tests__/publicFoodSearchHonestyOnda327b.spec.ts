import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 327B — busca: catalogo publico de pratos fora do SSOT.
 * `getPublicFoodCatalog` montava ilike cru com sanitizeForILike nos
 * itens: termo impesquisavel ("%%%") era ignorado e listava todos os
 * pratos (sucesso falso); termo sem acento ("maracuja") nao casava
 * "Suco de maracuja" com acento (vazio falso). O SSOT
 * buildSafeOrILikeFilter (variante acento-insensivel) ja existia e ja
 * cobre a busca de restaurantes (311B) e o gestor de cardapio (326B).
 */
const mocks = vi.hoisted(() => ({
  results: new Map<string, { data: unknown; error: unknown }>(),
  orCalls: [] as Array<{ table: string; filter: string }>,
  fromCalls: [] as string[],
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      mocks.fromCalls.push(table);
      const result = () =>
        Promise.resolve(mocks.results.get(table) ?? { data: [], error: null });
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "in", "order", "range", "limit", "not", "lte", "gte"]) {
        builder[method] = () => builder;
      }
      builder.eq = () => builder;
      builder.or = (filter: string) => {
        mocks.orCalls.push({ table, filter });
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

function seedCasaVerdeComMaracuja() {
  mocks.results.set("gastronomy_profiles", {
    data: [
      {
        business_id: "biz-1",
        id: "gp-1",
        status: "active",
        cuisine_type: "saudavel",
        price_range: "$$",
        delivery_enabled: true,
        takeout_enabled: true,
      },
    ],
    error: null,
  });
  mocks.results.set("business_data", {
    data: [
      {
        id: "biz-1",
        profile_id: "prof-1",
        business_name: "Casa Verde",
        description: "Comida natural",
        slug: "casa-verde",
        geographic_path: "salvador",
        rating: 4.8,
      },
    ],
    error: null,
  });
  mocks.results.set("menus", {
    data: [{ id: "menu-1", business_id: "biz-1" }],
    error: null,
  });
  mocks.results.set("menu_categories", {
    data: [{ id: "cat-1", menu_id: "menu-1", name: "Bebidas" }],
    error: null,
  });
  mocks.results.set("menu_items", {
    data: [
      {
        id: "item-1",
        category_id: "cat-1",
        name: "Suco de maracujá",
        base_price: 12,
        metadata: {},
      },
    ],
    error: null,
  });
}

describe("busca do catalogo publico de pratos (onda 327B)", () => {
  beforeEach(() => {
    mocks.results.clear();
    mocks.orCalls.length = 0;
    mocks.fromCalls.length = 0;
  });

  it("termo impesquisavel falha fechado: vazio sem consultar, nunca lista tudo", async () => {
    seedCasaVerdeComMaracuja();
    const items = await getPublicFoodCatalog({
      territoryFilter,
      searchQuery: "%%%",
    });
    expect(items).toEqual([]);
    expect(mocks.fromCalls).toEqual([]);
  });

  it("termo sem acento gera variante acento-insensivel do SSOT nos itens", async () => {
    seedCasaVerdeComMaracuja();
    await getPublicFoodCatalog({ territoryFilter, searchQuery: "maracuja" });
    const itemFilters = mocks.orCalls
      .filter((call) => call.table === "menu_items")
      .map((call) => call.filter);
    expect(itemFilters).toHaveLength(1);
    expect(itemFilters[0]).toContain("name.ilike.%m_r___j_%");
    expect(itemFilters[0]).toContain("description.ilike.%m_r___j_%");
  });

  it("termo com acento tambem gera a variante (casa a forma sem acento)", async () => {
    seedCasaVerdeComMaracuja();
    await getPublicFoodCatalog({ territoryFilter, searchQuery: "maracujá" });
    const itemFilters = mocks.orCalls
      .filter((call) => call.table === "menu_items")
      .map((call) => call.filter);
    expect(itemFilters).toHaveLength(1);
    expect(itemFilters[0]).toContain("name.ilike.%m_r___j_%");
  });

  it("sem busca (ou so espacos), listagem identica e sem ilike nos itens", async () => {
    seedCasaVerdeComMaracuja();
    const semBusca = await getPublicFoodCatalog({ territoryFilter });
    expect(semBusca.map((item) => item.name)).toEqual(["Suco de maracujá"]);
    const soEspacos = await getPublicFoodCatalog({
      territoryFilter,
      searchQuery: "   ",
    });
    expect(soEspacos.map((item) => item.name)).toEqual(["Suco de maracujá"]);
    expect(mocks.orCalls.filter((call) => call.table === "menu_items")).toEqual([]);
  });
});
