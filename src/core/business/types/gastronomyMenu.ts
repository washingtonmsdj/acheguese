/**
 * Gastronomy menu contracts - Core SSOT.
 *
 * Persistence/read-model contracts live here. Cart and checkout presentation
 * state remain module-owned because they depend on the checkout flow.
 */
import type { Json } from '@/integrations/supabase';

// Reexportado para consumidores fora do core (ex.: app/pages) que usam os contratos
// deste arquivo e precisam do tipo Json sem importar @/integrations/supabase direto
// (a entrada da integracao so e permitida em caminhos de fronteira de dados).
export type { Json } from '@/integrations/supabase';
import type { ProvenanceVerdict } from '../dataProvenance';

export interface Menu {
  id: string;
  business_id: string;
  name: string;
  description?: string;
  is_active: boolean;
  display_order: number;
  available_days?: number[];
  available_start_time?: string;
  available_end_time?: string;
  created_at: string;
  updated_at: string;
}

export interface MenuCategory {
  id: string;
  menu_id: string;
  name: string;
  description?: string;
  display_order: number;
  is_available: boolean;
  created_at: string;
  updated_at: string;
}

export interface MenuItem {
  id: string;
  category_id: string;
  name: string;
  description?: string;
  base_price: number;
  image_url?: string;
  preparation_time?: number;
  calories?: number;
  is_vegetarian: boolean;
  is_vegan: boolean;
  is_gluten_free: boolean;
  is_lactose_free: boolean;
  is_spicy: boolean;
  spicy_level?: number;
  ingredients?: string[];
  allergens?: string[];
  is_available: boolean;
  is_featured: boolean;
  display_order: number;
  metadata: Json;
  created_at: string;
  updated_at: string;
}

export interface MenuItemVariant {
  id: string;
  item_id: string;
  name: string;
  description?: string;
  price_adjustment: number;
  is_default: boolean;
  is_available: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface MenuItemAddon {
  id: string;
  item_id: string;
  name: string;
  description?: string;
  price: number;
  max_quantity: number;
  is_available: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface MenuItemAvailability {
  id: string;
  item_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_available: boolean;
  created_at: string;
  updated_at: string;
}

export type DiscountType = 'percentage' | 'fixed_amount' | 'buy_x_get_y';

/**
 * Escopo dos itens aplicaveis (fase 2 de applicable_items):
 * 'all' = todos os itens; 'selected' = somente applicable_items
 * (vazio = nenhum item, fail-closed).
 */
export type MenuPromotionApplicableScope = 'all' | 'selected';

/** Limites defensivos da escrita/listagem de promocoes (SSOT em types/). */
export const MENU_PROMOTION_MAX_TITLE_LENGTH = 160;
export const MENU_PROMOTION_MAX_DESCRIPTION_LENGTH = 1000;
export const MENU_PROMOTION_MAX_APPLICABLE_ITEMS = 500;
export const MENU_PROMOTION_MAX_RULES_JSON_LENGTH = 4096;
export const MENU_PROMOTION_MAX_LIST = 200;

export interface MenuPromotion {
  id: string;
  business_id: string;
  title: string;
  description?: string;
  discount_type: DiscountType;
  discount_value: number;
  rules: Json;
  applicable_scope: MenuPromotionApplicableScope;
  /** Ids resolvidos da juncao menu_promotion_items (fase 2). */
  applicable_items: string[];
  valid_from: string;
  valid_until: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MenuItemWithRelations extends MenuItem {
  variants?: MenuItemVariant[];
  addons?: MenuItemAddon[];
  availability?: MenuItemAvailability[];
  category?: MenuCategory;
}

export interface MenuWithCategories extends Menu {
  categories: (MenuCategory & {
    items: MenuItemWithRelations[];
  })[];
}

/**
 * Pedibilidade por categoria (SSOT cliente, fail-closed).
 *
 * Categoria inativa (`is_available !== true`) ou desconhecida (sem
 * categoria provada) nao vende: o item some do cardapio publico/CTA,
 * nao entra no carrinho e e barrado no recheck do checkout. Quem
 * monta o menu (snapshot RPC, queries diretas) anexa a categoria ao
 * item para esta decisao ser a mesma em menu, carrinho e checkout.
 */
export function isMenuCategoryOrderable(
  category: Pick<MenuCategory, 'is_available'> | null | undefined,
): boolean {
  return category?.is_available === true;
}

export function orderableMenuCategories(
  menu: MenuWithCategories | null | undefined,
): MenuWithCategories['categories'] {
  if (!menu) return [];
  return menu.categories.filter((category) =>
    isMenuCategoryOrderable(category),
  );
}

export function isMenuItemOrderable(
  item: Pick<MenuItemWithRelations, 'is_available' | 'category'>,
  category?: Pick<MenuCategory, 'is_available'> | null,
): boolean {
  return (
    item.is_available === true &&
    isMenuCategoryOrderable(category ?? item.category)
  );
}

/** Ids de itens pediveis (item ativo em categoria ativa) dos menus dados. */
export function orderableMenuItemIds(
  menus: readonly (MenuWithCategories | null | undefined)[],
): Set<string> {
  const ids = new Set<string>();
  for (const menu of menus) {
    for (const category of orderableMenuCategories(menu)) {
      for (const item of category.items ?? []) {
        if (item.is_available === true && item.category_id === category.id) {
          ids.add(item.id);
        }
      }
    }
  }
  return ids;
}

export interface PublicGastronomyFoodItem {
  id: string;
  business_data_id: string;
  business_profile_id: string;
  menu_id: string;
  category_id: string;
  name: string;
  description?: string;
  price: number;
  original_price?: number;
  image_url?: string;
  category: string;
  tags: string[];
  business_name: string;
  business_slug: string;
  business_cuisine: string;
  business_rating: number;
  business_neighborhood: string;
  business_geographic_path: string;
  business_latitude?: number;
  business_longitude?: number;
  // Tri-estado (onda 22): null = horario nao informado.
  business_is_open: boolean | null;
  business_delivery_enabled: boolean;
  business_takeout_enabled: boolean;
  business_delivery_time_min?: number;
  business_delivery_time_max?: number;
  business_delivery_fee?: number;
  is_featured: boolean;
  is_promotion: boolean;
  is_vegetarian: boolean;
  is_vegan: boolean;
  is_spicy: boolean;
  is_gluten_free: boolean;
  orders_count: number;
  /** Proveniência do preço/item; só `verificado` sustenta selo. */
  provenance_verdict: ProvenanceVerdict;
}

export interface CreateMenuInput {
  business_id: string;
  name: string;
  description?: string;
  is_active?: boolean;
  display_order?: number;
  available_days?: number[];
  available_start_time?: string;
  available_end_time?: string;
}

export type UpdateMenuInput = Partial<CreateMenuInput>;

export interface CreateMenuCategoryInput {
  menu_id: string;
  name: string;
  description?: string;
  display_order?: number;
  is_available?: boolean;
}

export type UpdateMenuCategoryInput = Partial<CreateMenuCategoryInput>;

export interface CreateMenuItemInput {
  category_id: string;
  name: string;
  description?: string;
  base_price: number;
  image_url?: string;
  preparation_time?: number;
  calories?: number;
  is_vegetarian?: boolean;
  is_vegan?: boolean;
  is_gluten_free?: boolean;
  is_lactose_free?: boolean;
  is_spicy?: boolean;
  spicy_level?: number;
  ingredients?: string[];
  allergens?: string[];
  is_available?: boolean;
  is_featured?: boolean;
  display_order?: number;
  metadata?: Json;
}

export type UpdateMenuItemInput = Partial<CreateMenuItemInput>;

export interface CreateMenuItemVariantInput {
  item_id: string;
  name: string;
  description?: string;
  price_adjustment: number;
  is_default?: boolean;
  is_available?: boolean;
  display_order?: number;
}

export type UpdateMenuItemVariantInput = Partial<CreateMenuItemVariantInput>;

export interface CreateMenuItemAddonInput {
  item_id: string;
  name: string;
  description?: string;
  price: number;
  max_quantity?: number;
  is_available?: boolean;
  display_order?: number;
}

export type UpdateMenuItemAddonInput = Partial<CreateMenuItemAddonInput>;

export interface CreateMenuPromotionInput {
  business_id: string;
  title: string;
  description?: string;
  discount_type: DiscountType;
  discount_value: number;
  rules?: Json;
  applicable_scope?: MenuPromotionApplicableScope;
  applicable_items?: string[];
  valid_from: string;
  valid_until: string;
  is_active?: boolean;
}

export type UpdateMenuPromotionInput = Partial<CreateMenuPromotionInput>;

export interface MenuItemFilters {
  category_id?: string;
  is_featured?: boolean;
  is_vegetarian?: boolean;
  is_vegan?: boolean;
  is_gluten_free?: boolean;
  is_lactose_free?: boolean;
  search?: string;
}
