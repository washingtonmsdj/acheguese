/**
 * AdminGastronomyService - SSOT de governanca administrativa de gastronomia
 *
 * Ownership:
 * - Catalogo/menu (profiles, menus, categories, items): admin gastronomia
 * - Promocoes/cupons: ownership funcional em admin promocoes/cupons, com
 *   leitura consolidada aqui para fronteira de governanca do vertical.
 */

import { parseFareMoney } from "@/core/mobility/services/fareMoney";
import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { buildSafeILikePattern } from "@/shared/utils/sqlSanitization";
import type { GastronomyProfile } from "../types/adminDatabase.types";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type SingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  update(values: Record<string, unknown>): TableClient<TRow>;
  delete(): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  ilike(column: string, value: string): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  single(): Promise<SingleQueryPayload<TRow>>;
};

type AdminGastronomyDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const db = supabase as unknown as AdminGastronomyDbClient;

type GastronomyProfileRow = Tables<"gastronomy_profiles">;
type MenuRow = Tables<"menus">;
type MenuCategoryRow = Tables<"menu_categories">;
type MenuItemRow = Tables<"menu_items">;
type MenuPromotionRow = Tables<"menu_promotions">;
type PizzaNicheConfigRow = Tables<"pizza_niche_configs">;
type PizzaIdRow =
  | Tables<"pizza_sizes">
  | Tables<"pizza_flavors">
  | Tables<"pizza_edges">
  | Tables<"pizza_doughs">;
type BusinessDataRow = Tables<"business_data">;
type PromotionSummaryRow = {
  id: string;
  business_id: string;
  is_active: boolean;
  expires_at: string | null;
};

type BusinessSummaryRow = Pick<BusinessDataRow, "id" | "business_name" | "slug" | "category">;
type BusinessNameRow = Pick<BusinessDataRow, "id" | "business_name">;

type GastronomyProfileWithBusinessRow = GastronomyProfileRow & {
  business?: BusinessSummaryRow | readonly BusinessSummaryRow[] | null;
};

export interface GastronomyStats {
  total: number;
  active: number;
  inactive: number;
  byCategory: Record<string, number>;
  byPriceRange: Record<string, number>;
  withDelivery: number;
  withMenu: number;
}

export interface MenuStats {
  totalMenus: number;
  totalItems: number;
  totalCategories: number;
  avgItemsPerMenu: number | null;
  avgPricePerItem: number | null;
}

export interface AdminGastronomyMenuRecord {
  id: string;
  business_id: string;
  name: string;
  is_active: boolean;
  categoryCount: number;
  itemCount: number;
  businessName: string | null;
}

export interface AdminGastronomyItemRecord {
  id: string;
  name: string;
  categoryName: string | null;
  menuName: string | null;
  businessName: string | null;
  basePrice: number | null;
  is_available: boolean;
  image_url: string | null;
}

export interface GastronomyIntegritySummary {
  profilesWithoutMenus: number;
  menusWithoutCategories: number;
  categoriesWithoutItems: number;
  itemsWithoutPrice: number;
  itemsWithoutImage: number;
  inactiveProfilesWithActiveMenus: number;
}

export interface GastronomyPromotionOwnershipSummary {
  gastronomyBusinesses: number;
  promotionsTotal: number;
  promotionsActive: number;
  couponsTotal: number | null;
  couponsActive: number | null;
  menuPromotionsTotal: number;
  menuPromotionsActive: number;
}

export interface BusinessWithNiche {
  id: string;
  name: string;
  slug: string;
  nicheKey: string | null;
  cuisineType: string | null;
  status: string;
  createdAt: string;
}

export interface PizzaCatalogSummary {
  businessId: string;
  businessName: string;
  config: {
    defaultPriceRule: string;
    allowHalfHalf: boolean;
    allowThreeFlavors: boolean;
    allowFourFlavors: boolean;
  };
  sizesCount: number;
  flavorsCount: number;
  edgesCount: number;
  doughsCount: number;
}

type NicheBusinessRow = {
  business_id: string;
  niche_key: string | null;
  cuisine_type: string | null;
  status: string;
  created_at: string;
  business?: {
    business_name?: string | null;
    slug?: string | null;
  } | null;
};

function normalizeBusinessSummary(
  value: GastronomyProfileWithBusinessRow["business"],
): { id: string; name: string; slug: string | null; logo_url: null; category: string | null } | null {
  const resolved = Array.isArray(value) ? value[0] : value;
  if (!resolved) return null;

  return {
    id: resolved.id,
    name: resolved.business_name,
    slug: resolved.slug,
    logo_url: null,
    category: resolved.category,
  };
}

const EXHAUSTIVE_PAGE_SIZE = 1000;
const IN_CHUNK_SIZE = 200;

// Leitura agregada exaustiva: sem range, o PostgREST corta em 1000 linhas
// e a metrica vira parcial silenciosa. Erro ou payload nulo nunca viram
// vazio/zero inventado.
async function fetchAllRows<TRow>(
  label: string,
  makeQuery: () => TableClient<TRow>,
): Promise<TRow[]> {
  const rows: TRow[] = [];
  for (let from = 0; ; from += EXHAUSTIVE_PAGE_SIZE) {
    const { data, error } = await makeQuery()
      .order("id", { ascending: true })
      .range(from, from + EXHAUSTIVE_PAGE_SIZE - 1);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error(`${label}: resposta sem dados.`);
    rows.push(...data);
    if (data.length < EXHAUSTIVE_PAGE_SIZE) return rows;
  }
}

async function fetchAllRowsByIds<TRow>(
  label: string,
  ids: readonly string[],
  makeQuery: (chunk: string[]) => TableClient<TRow>,
): Promise<TRow[]> {
  const rows: TRow[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK_SIZE) {
    rows.push(...(await fetchAllRows(label, () => makeQuery(ids.slice(i, i + IN_CHUNK_SIZE)))));
  }
  return rows;
}

function requireCount(result: QueryPayload<unknown>, label: string): number {
  if (result.error) throw result.error;
  if (typeof result.count !== "number" || !Number.isInteger(result.count) || result.count < 0) {
    throw new Error(`${label}: contagem ausente na resposta.`);
  }
  return result.count;
}

function requirePagePayload<TRow>(
  result: QueryPayload<TRow>,
  label: string,
): { data: TRow[]; count: number } {
  const count = requireCount(result, label);
  if (!Array.isArray(result.data)) throw new Error(`${label}: resposta sem dados.`);
  return { data: result.data, count };
}

function validatePageLimit(page: number, limit: number, label: string): void {
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1) {
    throw new Error(`${label}: pagina/limite invalidos.`);
  }
}

class AdminGastronomyServiceClass {
  private readonly db = db;

  async getStats(): Promise<GastronomyStats> {
    try {
      const typedProfiles = await fetchAllRows("AdminGastronomyService.getStats", () =>
        this.db
          .from<Pick<GastronomyProfileRow, "id" | "business_id" | "status" | "cuisine_type" | "price_range" | "delivery_enabled">>("gastronomy_profiles")
          .select("id, business_id, status, cuisine_type, price_range, delivery_enabled"),
      );
      const categoryCounts = new Map<string, number>();
      const priceRangeCounts = new Map<string, number>();

      typedProfiles.forEach((profile) => {
        const category = profile.cuisine_type || "outros";
        categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);
        const priceRange = profile.price_range || "nao informado";
        priceRangeCounts.set(priceRange, (priceRangeCounts.get(priceRange) || 0) + 1);
      });

      // withMenu = perfis cujo negocio tem menu (distinto), nao o total de
      // menus: contar menus podia passar do total de perfis.
      const menus = await fetchAllRows("AdminGastronomyService.getStats.menus", () =>
        this.db.from<Pick<MenuRow, "id" | "business_id">>("menus").select("id, business_id"),
      );
      const businessIdsWithMenu = new Set(menus.map((menu) => menu.business_id));

      return {
        total: typedProfiles.length,
        active: typedProfiles.filter((profile) => profile.status === "active").length,
        inactive: typedProfiles.filter((profile) => profile.status !== "active").length,
        byCategory: Object.fromEntries(categoryCounts.entries()),
        byPriceRange: Object.fromEntries(priceRangeCounts.entries()),
        withDelivery: typedProfiles.filter((profile) => profile.delivery_enabled).length,
        withMenu: typedProfiles.filter((profile) => businessIdsWithMenu.has(profile.business_id)).length,
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getStats", error);
      throw error;
    }
  }

  async getMenuStats(): Promise<MenuStats> {
    try {
      const [menusResult, categoriesResult, items] = await Promise.all([
        this.db.from<MenuRow>("menus").select("id", { count: "exact", head: true }),
        this.db.from<MenuCategoryRow>("menu_categories").select("id", { count: "exact", head: true }),
        fetchAllRows("AdminGastronomyService.getMenuStats.items", () =>
          this.db
            .from<Pick<MenuItemRow, "id" | "base_price">>("menu_items")
            .select("id, base_price"),
        ),
      ]);

      const totalMenus = requireCount(menusResult, "AdminGastronomyService.getMenuStats.menus");
      const totalCategories = requireCount(categoriesResult, "AdminGastronomyService.getMenuStats.categories");
      const totalItems = items.length;

      const prices = items
        .map((item) => parseFareMoney(item.base_price))
        .filter((price): price is number => price !== null && price > 0);

      return {
        totalMenus,
        totalItems,
        totalCategories,
        // Sem denominador medido, media e null — nunca 0 inventado.
        avgItemsPerMenu: totalMenus > 0 ? totalItems / totalMenus : null,
        avgPricePerItem:
          prices.length > 0 ? prices.reduce((sum, price) => sum + price, 0) / prices.length : null,
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getMenuStats", error);
      throw error;
    }
  }

  async getAllProfiles(params: {
    page?: number;
    limit?: number;
    search?: string;
    cuisineType?: string;
    priceRange?: string;
    isActive?: boolean;
  } = {}) {
    const { page = 1, limit = 20, search, cuisineType, priceRange, isActive } = params;

    try {
      validatePageLimit(page, limit, "AdminGastronomyService.getAllProfiles");
      let query = this.db
        .from<GastronomyProfileWithBusinessRow>("gastronomy_profiles")
        .select(
          `
          *,
          business:business_data!inner(
            id,
            business_name,
            slug,
            category
          )
        `,
          { count: "exact" },
        );

      if (search) {
        const searchPattern = buildSafeILikePattern(search);
        if (searchPattern) {
          const businesses = await fetchAllRows("AdminGastronomyService.getAllProfiles.search", () =>
            this.db
              .from<BusinessNameRow>("business_data")
              .select("id, business_name")
              .ilike("business_name", searchPattern),
          );
          const businessIds = businesses.map((business) => business.id);
          if (businessIds.length === 0) {
            return { data: [], count: 0, page, limit, totalPages: 0 };
          }

          query = query.in("business_id", businessIds);
        }
      }
      if (cuisineType) {
        query = query.eq("cuisine_type", cuisineType);
      }
      if (priceRange) {
        query = query.eq("price_range", priceRange);
      }
      if (isActive !== undefined) {
        query = query.eq("status", isActive ? "active" : "inactive");
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;
      const result = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      const { data, count } = requirePagePayload(result, "AdminGastronomyService.getAllProfiles");

      return {
        data: data.map((profile) => ({
          ...profile,
          business: normalizeBusinessSummary(profile.business),
        })),
        count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getAllProfiles", error);
      throw error;
    }
  }

  async toggleActive(profileId: string, isActive: boolean): Promise<boolean> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await this.db
        .from<GastronomyProfileRow>("gastronomy_profiles")
        .update({ status: isActive ? "active" : "inactive" })
        .eq("id", profileId)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Perfil de gastronomia nao encontrado ou sem permissao para alterar.");
      return true;
    } catch (error) {
      logger.error("AdminGastronomyService.toggleActive", error);
      return false;
    }
  }

  async deleteProfile(profileId: string): Promise<boolean> {
    try {
      const { data, error } = await this.db
        .from("gastronomy_profiles")
        .delete()
        .eq("id", profileId)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Perfil de gastronomia nao encontrado ou sem permissao para excluir.");
      return true;
    } catch (error) {
      logger.error("AdminGastronomyService.deleteProfile", error);
      return false;
    }
  }

  async getAllMenus(params: {
    page?: number;
    limit?: number;
    search?: string;
    isActive?: boolean;
  } = {}) {
    const { page = 1, limit = 20, search, isActive } = params;

    try {
      validatePageLimit(page, limit, "AdminGastronomyService.getAllMenus");
      let query = this.db.from<MenuRow>("menus").select("*", { count: "exact" });

      if (search) {
        const searchPattern = buildSafeILikePattern(search);
        if (searchPattern) query = query.ilike("name", searchPattern);
      }
      if (isActive !== undefined) query = query.eq("is_active", isActive);

      const from = (page - 1) * limit;
      const to = from + limit - 1;
      const result = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      const { data: menus, count } = requirePagePayload(result, "AdminGastronomyService.getAllMenus");
      if (menus.length === 0) {
        return { data: [], count, page, limit, totalPages: Math.ceil(count / limit) };
      }

      const menuIds = menus.map((menu) => menu.id);
      const businessIds = [...new Set(menus.map((menu) => menu.business_id))];

      const [categories, businesses] = await Promise.all([
        fetchAllRowsByIds("AdminGastronomyService.getAllMenus.categories", menuIds, (chunk) =>
          this.db
            .from<Pick<MenuCategoryRow, "id" | "menu_id">>("menu_categories")
            .select("id, menu_id")
            .in("menu_id", chunk),
        ),
        fetchAllRowsByIds("AdminGastronomyService.getAllMenus.businesses", businessIds, (chunk) =>
          this.db
            .from<BusinessNameRow>("business_data")
            .select("id, business_name")
            .in("id", chunk),
        ),
      ]);
      const categoriesByMenu = new Map<string, number>();
      categories.forEach((category) => {
        categoriesByMenu.set(category.menu_id, (categoriesByMenu.get(category.menu_id) || 0) + 1);
      });

      // Query items using category ids only when available.
      const categoryIds = categories.map((category) => category.id);
      let itemRows: Array<{ id: string; category_id: string }> = [];
      if (categoryIds.length > 0) {
        itemRows = await fetchAllRowsByIds(
          "AdminGastronomyService.getAllMenus.items",
          categoryIds,
          (chunk) =>
            this.db
              .from<Pick<MenuItemRow, "id" | "category_id">>("menu_items")
              .select("id, category_id")
              .in("category_id", chunk),
        );
      }

      const menuByCategory = new Map<string, string>();
      categories.forEach((category) => menuByCategory.set(category.id, category.menu_id));

      const itemsByMenu = new Map<string, number>();
      itemRows.forEach((item) => {
        const menuId = menuByCategory.get(item.category_id);
        if (!menuId) return;
        itemsByMenu.set(menuId, (itemsByMenu.get(menuId) || 0) + 1);
      });

      const businessNameById = new Map(
        businesses.map((business) => [business.id, business.business_name]),
      );

      const enrichedMenus: AdminGastronomyMenuRecord[] = menus.map((menu) => ({
        id: menu.id,
        business_id: menu.business_id,
        name: menu.name,
        is_active: menu.is_active,
        categoryCount: categoriesByMenu.get(menu.id) || 0,
        itemCount: itemsByMenu.get(menu.id) || 0,
        businessName: businessNameById.get(menu.business_id) || null,
      }));

      return {
        data: enrichedMenus,
        count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getAllMenus", error);
      throw error;
    }
  }

  async getAllMenuItems(params: {
    page?: number;
    limit?: number;
    search?: string;
    categoryId?: string;
    isAvailable?: boolean;
  } = {}) {
    const { page = 1, limit = 20, search, categoryId, isAvailable } = params;

    try {
      validatePageLimit(page, limit, "AdminGastronomyService.getAllMenuItems");
      let query = this.db
        .from<Pick<MenuItemRow, "id" | "name" | "category_id" | "base_price" | "is_available" | "image_url">>("menu_items")
        .select("id, name, category_id, base_price, is_available, image_url", { count: "exact" });

      if (search) {
        const searchPattern = buildSafeILikePattern(search);
        if (searchPattern) query = query.ilike("name", searchPattern);
      }
      if (categoryId) query = query.eq("category_id", categoryId);
      if (isAvailable !== undefined) query = query.eq("is_available", isAvailable);

      const from = (page - 1) * limit;
      const to = from + limit - 1;
      const result = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      const { data: items, count } = requirePagePayload(result, "AdminGastronomyService.getAllMenuItems");
      if (items.length === 0) {
        return { data: [], count, page, limit, totalPages: Math.ceil(count / limit) };
      }

      const categoryIds = [...new Set(items.map((item) => item.category_id))];
      const categories = await fetchAllRowsByIds(
        "AdminGastronomyService.getAllMenuItems.categories",
        categoryIds,
        (chunk) =>
          this.db
            .from<Pick<MenuCategoryRow, "id" | "name" | "menu_id">>("menu_categories")
            .select("id, name, menu_id")
            .in("id", chunk),
      );
      const categoryById = new Map<string, { name: string; menu_id: string }>(
        categories.map((category) => [category.id, { name: category.name, menu_id: category.menu_id }]),
      );

      const menuIds = [...new Set(categories.map((category) => category.menu_id))];
      const menus = await fetchAllRowsByIds(
        "AdminGastronomyService.getAllMenuItems.menus",
        menuIds,
        (chunk) =>
          this.db
            .from<Pick<MenuRow, "id" | "name" | "business_id">>("menus")
            .select("id, name, business_id")
            .in("id", chunk),
      );
      const menuById = new Map<string, { name: string; business_id: string }>(
        menus.map((menu) => [menu.id, { name: menu.name, business_id: menu.business_id }]),
      );

      const businessIds = [...new Set(menus.map((menu) => menu.business_id))];
      const businesses = await fetchAllRowsByIds(
        "AdminGastronomyService.getAllMenuItems.businesses",
        businessIds,
        (chunk) =>
          this.db
            .from<BusinessNameRow>("business_data")
            .select("id, business_name")
            .in("id", chunk),
      );
      const businessById = new Map<string, string | null>(
        businesses.map((business) => [business.id, business.business_name]),
      );

      const enrichedItems: AdminGastronomyItemRecord[] = items.map((item) => {
        const category = categoryById.get(item.category_id);
        const menu = category ? menuById.get(category.menu_id) : null;
        const businessName = menu ? businessById.get(menu.business_id) || null : null;

        return {
          id: item.id,
          name: item.name,
          categoryName: category?.name || null,
          menuName: menu?.name || null,
          businessName,
          basePrice: parseFareMoney(item.base_price),
          is_available: item.is_available,
          image_url: item.image_url,
        };
      });

      return {
        data: enrichedItems,
        count,
        page,
        limit,
        totalPages: Math.ceil(count / limit),
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getAllMenuItems", error);
      throw error;
    }
  }

  async toggleMenuItem(itemId: string, isAvailable: boolean): Promise<boolean> {
    try {
      const { data, error } = await this.db
        .from("menu_items")
        .update({ is_available: isAvailable })
        .eq("id", itemId)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Item de cardapio nao encontrado ou sem permissao para alterar.");
      return true;
    } catch (error) {
      logger.error("AdminGastronomyService.toggleMenuItem", error);
      return false;
    }
  }

  async toggleMenu(menuId: string, isActive: boolean): Promise<boolean> {
    try {
      const { data, error } = await this.db
        .from("menus")
        .update({ is_active: isActive })
        .eq("id", menuId)
        .select("id");

      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0)
        throw new Error("Cardapio nao encontrado ou sem permissao para alterar.");
      return true;
    } catch (error) {
      logger.error("AdminGastronomyService.toggleMenu", error);
      return false;
    }
  }

  async getIntegritySummary(): Promise<GastronomyIntegritySummary> {
    try {
      const [profiles, menus, categories, items] = await Promise.all([
        fetchAllRows("AdminGastronomyService.getIntegritySummary.profiles", () =>
          this.db
            .from<Pick<GastronomyProfileRow, "id" | "business_id" | "status">>("gastronomy_profiles")
            .select("id, business_id, status"),
        ),
        fetchAllRows("AdminGastronomyService.getIntegritySummary.menus", () =>
          this.db
            .from<Pick<MenuRow, "id" | "business_id" | "is_active">>("menus")
            .select("id, business_id, is_active"),
        ),
        fetchAllRows("AdminGastronomyService.getIntegritySummary.categories", () =>
          this.db
            .from<Pick<MenuCategoryRow, "id" | "menu_id">>("menu_categories")
            .select("id, menu_id"),
        ),
        fetchAllRows("AdminGastronomyService.getIntegritySummary.items", () =>
          this.db
            .from<Pick<MenuItemRow, "id" | "category_id" | "base_price" | "image_url">>("menu_items")
            .select("id, category_id, base_price, image_url"),
        ),
      ]);

      const menusByBusinessId = new Map<string, number>();
      menus.forEach((menu) => {
        menusByBusinessId.set(menu.business_id, (menusByBusinessId.get(menu.business_id) || 0) + 1);
      });

      const categoriesByMenuId = new Map<string, string[]>();
      categories.forEach((category) => {
        const bucket = categoriesByMenuId.get(category.menu_id) || [];
        bucket.push(category.id);
        categoriesByMenuId.set(category.menu_id, bucket);
      });

      const itemsByCategoryId = new Map<string, number>();
      items.forEach((item) => {
        itemsByCategoryId.set(item.category_id, (itemsByCategoryId.get(item.category_id) || 0) + 1);
      });

      const profilesWithoutMenus = profiles.filter(
        (profile) => !menusByBusinessId.has(profile.business_id),
      ).length;

      const menusWithoutCategories = menus.filter(
        (menu) => (categoriesByMenuId.get(menu.id)?.length || 0) === 0,
      ).length;

      const categoriesWithoutItems = categories.filter(
        (category) => (itemsByCategoryId.get(category.id) || 0) === 0,
      ).length;

      const itemsWithoutPrice = items.filter((item) => !item.base_price || item.base_price <= 0).length;
      const itemsWithoutImage = items.filter((item) => !item.image_url).length;

      const activeMenuBusinessIds = new Set(
        menus.filter((menu) => menu.is_active).map((menu) => menu.business_id),
      );

      const inactiveProfilesWithActiveMenus = profiles.filter(
        (profile) => profile.status !== "active" && activeMenuBusinessIds.has(profile.business_id),
      ).length;

      return {
        profilesWithoutMenus,
        menusWithoutCategories,
        categoriesWithoutItems,
        itemsWithoutPrice,
        itemsWithoutImage,
        inactiveProfilesWithActiveMenus,
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getIntegritySummary", error);
      throw error;
    }
  }

  async getPromotionOwnershipSummary(): Promise<GastronomyPromotionOwnershipSummary> {
    try {
      const profiles = await fetchAllRows(
        "AdminGastronomyService.getPromotionOwnershipSummary.profiles",
        () =>
          this.db
            .from<Pick<GastronomyProfileRow, "id" | "business_id">>("gastronomy_profiles")
            .select("id, business_id"),
      );
      const businessIds = [...new Set(profiles.map((row) => row.business_id))];

      if (businessIds.length === 0) {
        return {
          gastronomyBusinesses: 0,
          promotionsTotal: 0,
          promotionsActive: 0,
          // Cupons nao tem vinculo com empresa: nao mensuravel aqui (null),
          // nunca 0/0 como se tivesse sido medido.
          couponsTotal: null,
          couponsActive: null,
          menuPromotionsTotal: 0,
          menuPromotionsActive: 0,
        };
      }

      const [promotions, menuPromotions] = await Promise.all([
        fetchAllRowsByIds(
          "AdminGastronomyService.getPromotionOwnershipSummary.promotions",
          businessIds,
          (chunk) =>
            this.db
              .from<PromotionSummaryRow>("promotions")
              .select("id, business_id, is_active, expires_at")
              .in("business_id", chunk),
        ),
        fetchAllRowsByIds(
          "AdminGastronomyService.getPromotionOwnershipSummary.menuPromotions",
          businessIds,
          (chunk) =>
            this.db
              .from<
                Pick<MenuPromotionRow, "id" | "business_id" | "is_active" | "valid_from" | "valid_until">
              >("menu_promotions")
              .select("id, business_id, is_active, valid_from, valid_until")
              .in("business_id", chunk),
        ),
      ]);

      const nowIso = new Date().toISOString();

      const promotionsActive = promotions.filter(
        (promotion) =>
          promotion.is_active && (!promotion.expires_at || promotion.expires_at > nowIso),
      ).length;


      // Ativa de verdade e is_active DENTRO da janela: contar so a
      // flag supercontava expiradas/futuras no resumo admin, enquanto
      // a leitura publica (getActiveMenuPromotions) ja filtrava a
      // janela — admin e publico discordavam do mesmo numero.
      const menuPromotionsActive = menuPromotions.filter(
        (promotion) =>
          promotion.is_active &&
          promotion.valid_from <= nowIso &&
          promotion.valid_until >= nowIso,
      ).length;

      return {
        gastronomyBusinesses: businessIds.length,
        promotionsTotal: promotions.length,
        promotionsActive,
        couponsTotal: null,
        couponsActive: null,
        menuPromotionsTotal: menuPromotions.length,
        menuPromotionsActive,
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getPromotionOwnershipSummary", error);
      throw error;
    }
  }

  /**
   * Busca empresas gastronomicas com nicho especifico (ex: 'pizza')
   */
  async getBusinessesByNiche(nicheKey: string, params: {
    page?: number;
    limit?: number;
    search?: string;
  } = {}): Promise<{ data: BusinessWithNiche[]; count: number; totalPages: number }> {
    const { page = 1, limit = 20, search } = params;

    try {
      validatePageLimit(page, limit, "AdminGastronomyService.getBusinessesByNiche");
      let query = this.db
        .from("gastronomy_profiles")
        .select(
          `
          business_id,
          niche_key,
          cuisine_type,
          status,
          created_at,
          business:business_data!inner(
            id,
            business_name,
            slug
          )
        `,
          { count: "exact" },
        )
        .eq("niche_key", nicheKey);

      if (search) {
        const searchPattern = buildSafeILikePattern(search);
        if (searchPattern) {
          const businesses = await fetchAllRows(
            "AdminGastronomyService.getBusinessesByNiche.search",
            () =>
              this.db
                .from<BusinessNameRow>("business_data")
                .select("id, business_name")
                .ilike("business_name", searchPattern),
          );
          const businessIds = businesses.map((business) => business.id);
          if (businessIds.length === 0) {
            return { data: [], count: 0, totalPages: 0 };
          }

          query = query.in("business_id", businessIds);
        }
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;

      const result = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      const { data, count } = requirePagePayload(
        result as QueryPayload<NicheBusinessRow>,
        "AdminGastronomyService.getBusinessesByNiche",
      );

      const businesses: BusinessWithNiche[] = data.map((row) => ({
        id: row.business_id,
        name: row.business?.business_name || "",
        slug: row.business?.slug || "",
        nicheKey: row.niche_key,
        cuisineType: row.cuisine_type,
        status: row.status,
        createdAt: row.created_at,
      }));

      return {
        data: businesses,
        count,
        totalPages: Math.ceil(count / limit),
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getBusinessesByNiche", error);
      throw error;
    }
  }

  /**
   * Obtem resumo do catalogo de pizzaria para visualizacao admin
   */
  async getPizzaCatalogSummary(businessId: string): Promise<PizzaCatalogSummary | null> {
    try {
      // Buscar dados em paralelo
      const [configRes, sizesRes, flavorsRes, edgesRes, doughsRes, businessRes] = await Promise.all([
        this.db.from<PizzaNicheConfigRow>("pizza_niche_configs").select("*").eq("business_id", businessId).single(),
        this.db.from<Pick<Tables<"pizza_sizes">, "id">>("pizza_sizes").select("id").eq("business_id", businessId),
        this.db.from<Pick<Tables<"pizza_flavors">, "id">>("pizza_flavors").select("id").eq("business_id", businessId),
        this.db.from<Pick<Tables<"pizza_edges">, "id">>("pizza_edges").select("id").eq("business_id", businessId),
        this.db.from<Pick<Tables<"pizza_doughs">, "id">>("pizza_doughs").select("id").eq("business_id", businessId),
        this.db.from<Pick<BusinessDataRow, "business_name">>("business_data").select("business_name").eq("id", businessId).single(),
      ]);

      if (configRes.error) {
        // So "linha nao encontrada" significa nao-pizzaria; outro erro
        // (rede/RLS) nao pode virar null nem contagens zeradas.
        if (configRes.error.code === "PGRST116") return null;
        throw configRes.error;
      }
      for (const res of [sizesRes, flavorsRes, edgesRes, doughsRes, businessRes]) {
        if (res.error) throw res.error;
        if (!res.data) throw new Error("AdminGastronomyService.getPizzaCatalogSummary: resposta sem dados.");
      }

      const config = configRes.data;
      if (!config) throw new Error("AdminGastronomyService.getPizzaCatalogSummary: resposta sem dados.");

      return {
        businessId,
        businessName: businessRes.data?.business_name || "",
        config: {
          defaultPriceRule: config.default_price_rule,
          allowHalfHalf: config.allow_half_half,
          allowThreeFlavors: config.allow_three_flavors,
          allowFourFlavors: config.allow_four_flavors,
        },
        sizesCount: (sizesRes.data as unknown[]).length,
        flavorsCount: (flavorsRes.data as unknown[]).length,
        edgesCount: (edgesRes.data as unknown[]).length,
        doughsCount: (doughsRes.data as unknown[]).length,
      };
    } catch (error) {
      logger.error("AdminGastronomyService.getPizzaCatalogSummary", error);
      throw error;
    }
  }
}

export const adminGastronomyService = new AdminGastronomyServiceClass();
