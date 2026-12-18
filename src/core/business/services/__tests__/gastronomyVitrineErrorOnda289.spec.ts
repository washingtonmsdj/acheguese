import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 289A — vitrine gastronomia: erro de leitura != lista vazia.
 * Antes, falha em perfis/business_data/menus/categorias/itens virava
 * [] e a landing afirmava "nenhum restaurante encontrado".
 */
const mocks = vi.hoisted(() => ({
  results: new Map<string, { data: unknown; error: unknown }>(),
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
      for (const method of ["select", "eq", "in", "or", "order", "range", "limit", "not", "lte", "gte"]) {
        builder[method] = () => builder;
      }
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
    toBusinessReadModel: (row: Record<string, unknown>) => row,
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
  OpeningHoursService: {},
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

import { getGastronomyBusinesses, getGastronomyBusinessesList } from "../gastronomy.queries";
import { getPublicFoodCatalog } from "../menu.queries";

const readError = { code: "57014", message: "statement timeout" };
const territoryFilter = { scope: "none" } as never;

function seedOperationalBusiness() {
  mocks.results.set("gastronomy_profiles", {
    data: [{ business_id: "biz-1", id: "gp-1", status: "active" }],
    error: null,
  });
  mocks.results.set("business_data", {
    data: [
      {
        id: "biz-1",
        profile_id: "prof-1",
        business_name: "Restaurante Teste",
        slug: "restaurante-teste",
        geographic_path: "salvador",
        business_data_id: "biz-1",
      },
    ],
    error: null,
  });
}

describe("vitrine gastronomia erro != vazio (onda 289A)", () => {
  beforeEach(() => {
    mocks.results.clear();
  });

  it("lista: erro nos perfis lanca em vez de virar pagina vazia", async () => {
    mocks.results.set("gastronomy_profiles", { data: null, error: readError });
    await expect(
      getGastronomyBusinessesList({ pageParam: 0, pageSize: 12, filters: {} }),
    ).rejects.toThrow(/statement timeout/);
  });

  it("lista: erro no business_data lanca em vez de virar pagina vazia", async () => {
    mocks.results.set("gastronomy_profiles", {
      data: [{ business_id: "biz-1" }],
      error: null,
    });
    mocks.results.set("business_data", { data: null, error: readError });
    await expect(
      getGastronomyBusinessesList({ pageParam: 0, pageSize: 12, filters: {} }),
    ).rejects.toThrow(/statement timeout/);
  });

  it("lista: vazio confirmado resolve pagina vazia de verdade", async () => {
    mocks.results.set("gastronomy_profiles", { data: [], error: null });
    await expect(
      getGastronomyBusinessesList({ pageParam: 0, pageSize: 12, filters: {} }),
    ).resolves.toEqual({ businesses: [], nextPage: null, totalCount: 0 });
  });

  it("businesses: erro lanca (catalogo de pratos nao finge territorio vazio)", async () => {
    mocks.results.set("gastronomy_profiles", { data: null, error: readError });
    await expect(getGastronomyBusinesses({})).rejects.toThrow(/statement timeout/);
  });

  it.each(["menus", "menu_categories", "menu_items"])(
    "catalogo de pratos: erro em %s lanca em vez de sumir em silencio",
    async (table) => {
      seedOperationalBusiness();
      mocks.results.set("menus", {
        data: [{ id: "menu-1", business_id: "biz-1" }],
        error: null,
      });
      mocks.results.set("menu_categories", {
        data: [{ id: "cat-1", menu_id: "menu-1", name: "Pratos" }],
        error: null,
      });
      mocks.results.set("menu_items", { data: [], error: null });
      mocks.results.set(table, { data: null, error: readError });
      await expect(getPublicFoodCatalog({ territoryFilter })).rejects.toThrow(
        /statement timeout/,
      );
    },
  );

  it("catalogo de pratos: sem itens confirmado resolve [] de verdade", async () => {
    seedOperationalBusiness();
    mocks.results.set("menus", {
      data: [{ id: "menu-1", business_id: "biz-1" }],
      error: null,
    });
    mocks.results.set("menu_categories", {
      data: [{ id: "cat-1", menu_id: "menu-1", name: "Pratos" }],
      error: null,
    });
    mocks.results.set("menu_items", { data: [], error: null });
    await expect(getPublicFoodCatalog({ territoryFilter })).resolves.toEqual([]);
  });
});
