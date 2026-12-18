import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 292A — vitrine gastronomia: busca de prato nao e intersecao.
 * Antes, o termo ia para o filtro de restaurantes (nome/descricao da
 * loja) E para o ilike dos itens: buscar "acai" nao achava o acai da
 * "Casa Verde", embora o placeholder prometa busca por prato.
 * A faixa de preco da vitrine tambem nao chegava ao catalogo.
 */
const mocks = vi.hoisted(() => ({
  results: new Map<string, { data: unknown; error: unknown }>(),
  orCalls: [] as Array<{ table: string; filter: string }>,
  eqCalls: [] as Array<{ table: string; column: string; value: unknown }>,
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const result = () =>
        Promise.resolve(mocks.results.get(table) ?? { data: [], error: null });
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "in", "order", "range", "limit", "not", "lte", "gte"]) {
        builder[method] = () => builder;
      }
      builder.eq = (column: string, value: unknown) => {
        mocks.eqCalls.push({ table, column, value });
        return builder;
      };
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

function seedCasaVerdeComAcai() {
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
    data: [{ id: "cat-1", menu_id: "menu-1", name: "Sobremesas" }],
    error: null,
  });
  mocks.results.set("menu_items", {
    data: [
      {
        id: "item-1",
        category_id: "cat-1",
        name: "Acai 500ml",
        base_price: 22,
        metadata: {},
      },
    ],
    error: null,
  });
}

describe("busca de prato na vitrine (onda 292A)", () => {
  beforeEach(() => {
    mocks.results.clear();
    mocks.orCalls.length = 0;
    mocks.eqCalls.length = 0;
  });

  it("termo do prato nao filtra restaurante pelo nome/descricao", async () => {
    seedCasaVerdeComAcai();
    const items = await getPublicFoodCatalog({
      territoryFilter,
      searchQuery: "acai",
    });
    expect(items.map((item) => item.name)).toEqual(["Acai 500ml"]);
    expect(items[0]?.business_name).toBe("Casa Verde");
    // O ilike do termo so pode ir para os itens, nunca para a loja.
    expect(mocks.orCalls.filter((call) => call.table === "business_data")).toEqual([]);
    expect(
      mocks.orCalls.some(
        (call) => call.table === "menu_items" && call.filter.includes("acai"),
      ),
    ).toBe(true);
  });

  it("faixa de preco da vitrine chega ao filtro de restaurantes", async () => {
    seedCasaVerdeComAcai();
    await getPublicFoodCatalog({ territoryFilter, priceRange: "$$" });
    expect(
      mocks.eqCalls.some(
        (call) =>
          call.table === "gastronomy_profiles" &&
          call.column === "price_range" &&
          call.value === "$$",
      ),
    ).toBe(true);
  });

  it("sem busca, nenhum ilike e aplicado", async () => {
    seedCasaVerdeComAcai();
    const items = await getPublicFoodCatalog({ territoryFilter });
    expect(items).toHaveLength(1);
    expect(mocks.orCalls).toEqual([]);
  });
});
