import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 300A — vitrine gastronomia: busca publica cega a acento e a
 * multi-palavra. A listagem de restaurantes e o catalogo de pratos
 * montavam ilike cru com sanitizeForILike: "hamburguer" nao casava
 * "Hamburguer" com acento no nome, "maracuja" nao casava "maracuja"
 * acentuado, e "pizza calabresa" exigia substring contigua (nao achava
 * "Pizza de calabresa"). O SSOT buildSafeOrILikeFilter (variante sem
 * acento) ja existia e era usado por classificados/admin; a vitrine
 * ficou para tras. Correcao: um grupo .or() por termo (AND entre
 * termos, como matchesSearchQuery do detalhe), cada grupo com termo
 * exato + variante insensivel a acento.
 */
const mocks = vi.hoisted(() => ({
  results: new Map<string, { data: unknown; error: unknown }>(),
  orCalls: [] as Array<{ table: string; filter: string }>,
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
      for (const method of ["select", "eq", "in", "order", "range", "limit", "not", "lte", "gte"]) {
        builder[method] = () => builder;
      }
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

import { getGastronomyBusinessesList } from "../gastronomy.queries";
import { getPublicFoodCatalog } from "../menu.queries";
import { buildSafeOrILikeFilters } from "@/shared/utils/sqlSanitization";

const territoryFilter = { scope: "none" } as never;

function seedLojaComCardapio() {
  mocks.results.set("gastronomy_profiles", {
    data: [
      {
        business_id: "biz-1",
        id: "gp-1",
        status: "active",
        cuisine_type: "pizzaria",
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
    data: [{ id: "cat-1", menu_id: "menu-1", name: "Pizzas" }],
    error: null,
  });
  mocks.results.set("menu_items", {
    data: [
      {
        id: "item-1",
        category_id: "cat-1",
        name: "Pizza de calabresa",
        base_price: 40,
        metadata: {},
      },
    ],
    error: null,
  });
}

describe("busca publica da vitrine: acento + multi-palavra (onda 300A)", () => {
  beforeEach(() => {
    mocks.results.clear();
    mocks.orCalls.length = 0;
  });

  it("SSOT gera um grupo por termo com variante sem acento", () => {
    const filters = buildSafeOrILikeFilters(
      ["business_name", "description"],
      "hamburguer calabresa",
    );
    expect(filters).toHaveLength(2);
    // Termo exato + variante com _ nas letras acentuaveis (casa acentuado).
    expect(filters[0]).toContain("business_name.ilike.%hamburguer%");
    expect(filters[0]).toContain("business_name.ilike.%h_mb_rg__r%");
    expect(filters[0]).toContain("description.ilike.%h_mb_rg__r%");
    expect(filters[1]).toContain("business_name.ilike.%calabresa%");
    expect(filters[1]).toContain("business_name.ilike.%__l_br_s_%");
    // Nenhum grupo exige a frase contigua.
    expect(filters.join(" ")).not.toContain("hamburguer calabresa");
  });

  it("listagem de restaurantes aplica AND de termos com acento", async () => {
    seedLojaComCardapio();
    await getGastronomyBusinessesList({
      pageParam: 0,
      pageSize: 12,
      filters: { search: "hamburguer calabresa" },
    });
    const loja = mocks.orCalls.filter((call) => call.table === "business_data");
    expect(loja).toHaveLength(2);
    expect(loja[0]?.filter).toContain("business_name.ilike.%h_mb_rg__r%");
    expect(loja[1]?.filter).toContain("business_name.ilike.%__l_br_s_%");
  });

  it("catalogo de pratos aplica AND de termos com acento nos itens", async () => {
    seedLojaComCardapio();
    await getPublicFoodCatalog({
      territoryFilter,
      searchQuery: "maracuja pizza",
    });
    const itens = mocks.orCalls.filter((call) => call.table === "menu_items");
    expect(itens).toHaveLength(2);
    expect(itens[0]?.filter).toContain("name.ilike.%maracuja%");
    expect(itens[0]?.filter).toContain("name.ilike.%m_r___j_%");
    expect(itens[0]?.filter).toContain("description.ilike.%m_r___j_%");
    expect(itens[1]?.filter).toContain("name.ilike.%p_zz_%");
  });

  it("busca so com separadores nao inventa filtro", async () => {
    seedLojaComCardapio();
    await getGastronomyBusinessesList({
      pageParam: 0,
      pageSize: 12,
      filters: { search: " %_ " },
    });
    expect(mocks.orCalls.filter((call) => call.table === "business_data")).toEqual([]);
    expect(buildSafeOrILikeFilters(["name"], " %_ ")).toEqual([]);
  });
});
