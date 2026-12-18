/**
 * Menu queries - read model.
 *
 * Todas as operacoes de leitura para menus, categorias e itens.
 */
import { logger } from '@/shared/utils/logger';
import { supabase } from '@/integrations/supabase';
import { isOpenNow } from '@/core/business/utils/openingHoursHelpers';
import { buildSafeOrILikeFilters } from '@/shared/utils/sqlSanitization';
import {
  chunkIds,
  fetchAllRows,
  fetchAllRowsInChunks,
  type ExhaustiveReadResult,
} from '@/shared/utils/exhaustiveRead';
import {
  isValidId,
  sanitizeSearchQuery,
} from '@/shared/validation';
import {
  getGastronomyBusiness,
  getGastronomyBusinesses,
} from './gastronomy.queries';
import { resolveGastronomyBusinessId } from './resolveGastronomyBusinessId';
import { isMenuPromotionDiscountValid } from './couponDiscount';
import {
  mapMenuPromotionRow,
  type MenuPromotionRowWithItems,
} from './menuPromotionApplicable';
import { resolveMediaAssetSource } from '@/core/media';
import { menuItemProvenanceVerdict } from '../dataProvenance';
import { isMenuItemSoldOut } from './menuItemAvailability';
import type { GastronomyBusinessFilters } from '../types';
import type {
  Menu,
  MenuCategory,
  MenuItem,
  MenuItemWithRelations,
  MenuWithCategories,
  MenuItemVariant,
  MenuItemAddon,
  MenuPromotion,
  MenuItemFilters,
  PublicGastronomyFoodItem,
  GastronomyBusiness,
} from '../types';

type QueryError = { code?: string; message?: string } | null;
type QueryResult<T> = Promise<{ data: T; error: QueryError; count?: number | null }>;

interface QueryBuilder<TRow> {
  select(
    columns?: string,
    options?: { count?: "exact" | "planned" | "estimated"; head?: boolean },
  ): QueryBuilder<TRow>;
  eq(column: string, value: unknown): QueryBuilder<TRow>;
  in(column: string, values: readonly unknown[]): QueryBuilder<TRow>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<TRow>;
  limit(count: number): QueryBuilder<TRow>;
  range(from: number, to: number): QueryBuilder<TRow>;
  or(filters: string): QueryBuilder<TRow>;
  not(column: string, operator: string, value: unknown): QueryBuilder<TRow>;
  lte(column: string, value: unknown): QueryBuilder<TRow>;
  gte(column: string, value: unknown): QueryBuilder<TRow>;
  maybeSingle(): QueryResult<TRow | null>;
  then<
    TResult1 = { data: TRow[]; error: QueryError; count?: number | null },
    TResult2 = never,
  >(
    onfulfilled?:
      | ((
          value: { data: TRow[]; error: QueryError; count?: number | null },
        ) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
}

interface MenuQueriesDbClient {
  from<TRow>(table: string): QueryBuilder<TRow>;
}

const menuQueriesDb = supabase as unknown as MenuQueriesDbClient;

// Listas completas paginam ate esgotar (SSOT exhaustiveRead): sem
// .range() o PostgREST corta em 1000 linhas em silencio. Ordem total
// display_order+id (desempate unico) para paginas nao repetirem nem
// pularem linhas; leitura em lotes de ids concatena fora de ordem,
// entao o conjunto final e reordenado aqui.
type DisplayOrderedRow = { id?: unknown; display_order?: unknown };

function byDisplayOrderThenId<T extends DisplayOrderedRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const orderA = typeof a.display_order === 'number' ? a.display_order : 0;
    const orderB = typeof b.display_order === 'number' ? b.display_order : 0;
    return orderA - orderB || String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });
}

type MenuItemRow = MenuItem & { menu_id?: string };

function withResolvedMenuImage<T extends { image_url?: string | null }>(item: T): T {
  return {
    ...item,
    image_url: resolveMediaAssetSource(item.image_url),
  };
}

// Internal helpers

/**
 *  Mapeia item para formato publico de catalogo
 */
function mapToPublicFoodItem(params: {
  item: MenuItem;
  category: MenuCategory;
  menu: Menu;
  business: GastronomyBusiness;
}): PublicGastronomyFoodItem {
  const { item, category, menu, business } = params;
  const metadata = (item.metadata && typeof item.metadata === 'object'
    ? (item.metadata as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  
  //  Validar coordenadas antes de usar (evitar null/NaN no MapLibre)
  const businessLatitude =
    typeof business.address?.latitude === 'number' &&
    !isNaN(business.address.latitude) &&
    isFinite(business.address.latitude)
      ? business.address.latitude
      : undefined;
      
  const businessLongitude =
    typeof business.address?.longitude === 'number' &&
    !isNaN(business.address.longitude) &&
    isFinite(business.address.longitude)
      ? business.address.longitude
      : undefined;

  return {
    id: item.id,
    business_data_id: business.business_data_id,
    business_profile_id: business.profile_id,
    menu_id: menu.id,
    category_id: category.id,
    name: item.name,
    description: item.description || undefined,
    price: item.base_price,
    original_price:
      typeof metadata.original_price === 'number' ? metadata.original_price : undefined,
    image_url: resolveMediaAssetSource(item.image_url) || undefined,
    category: category.name,
    tags: Array.isArray(metadata.tags) ? metadata.tags : [],
    business_name: business.name,
    business_slug: business.slug,
    business_cuisine: business.gastronomy_profile.cuisine_type,
    business_rating: business.rating,
    business_neighborhood: business.location?.name || '',
    business_geographic_path: business.geographic_path || '',
    business_latitude: businessLatitude,
    business_longitude: businessLongitude,
    business_is_open: isOpenNow(business.horario_funcionamento),
    business_delivery_enabled: business.gastronomy_profile.delivery_enabled,
    business_takeout_enabled: business.gastronomy_profile.takeout_enabled,
    business_delivery_time_min: business.gastronomy_profile.delivery_time_min,
    business_delivery_time_max: business.gastronomy_profile.delivery_time_max,
    business_delivery_fee: business.gastronomy_profile.delivery_fee,
    is_featured: item.is_featured,
    is_promotion: Boolean(metadata.is_promotion),
    is_vegetarian: item.is_vegetarian,
    is_vegan: item.is_vegan,
    is_spicy: item.is_spicy,
    is_gluten_free: item.is_gluten_free,
    orders_count:
      typeof metadata.orders_count === 'number' ? metadata.orders_count : 0,
    provenance_verdict: menuItemProvenanceVerdict(item.metadata),
  };
}

//  ============================================================
//  QUERIES - MENUS
//  ============================================================

/**
 *  Buscar menu por ID
 */
export async function getMenu(menuId: string): Promise<Menu | null> {
  try {
    if (!isValidId(menuId)) {
      logger.warn('[MenuQueries] Invalid menu ID provided:', menuId);
      return null;
    }

    const { data, error } = await supabase
      .from('menus')
      .select('*')
      .eq('id', menuId)
      .eq('is_active', true)
      .maybeSingle();

    if (error) {
      logger.error('[MenuQueries] Error fetching menu:', error);
      return null;
    }

    return data as Menu | null;
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return null;
  }
}

/**
 *  Buscar menus de um negocio.
 *
 *  Erro de leitura lanca (erro != cardapio vazio): [] so significa
 *  "negocio sem menu ativo" confirmado. Consumidores React Query
 *  exibem estado de erro com retry; quem compoe esta leitura
 *  (destaques, catalogo publico, uso) propaga a falha.
 */
export async function getMenusByBusiness(businessId: string): Promise<Menu[]> {
  if (!isValidId(businessId)) {
    logger.warn('[MenuQueries] Invalid business ID provided:', businessId);
    return [];
  }

  const resolvedBusinessId = await resolveGastronomyBusinessId(businessId);

  const { data, error } = await fetchAllRows<Menu>((from, to) =>
    supabase
      .from('menus')
      .select('*')
      .eq('business_id', resolvedBusinessId)
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );

  if (error) {
    logger.error('[MenuQueries] Error fetching menus:', error);
    throw new Error(
      `Nao foi possivel carregar os cardapios: ${error.message ?? 'erro de leitura'}`,
    );
  }

  return (data || []) as Menu[];
}

/**
 *  Buscar menu completo com categorias e itens
 */
export async function getMenuWithCategories(menuId: string): Promise<MenuWithCategories | null> {
  try {
    //  1. Buscar menu
    const menu = await getMenu(menuId);
    if (!menu) return null;

    //  2. Buscar categorias
    const { data: categories, error: catError } = await fetchAllRows<MenuCategory>(
      (from, to) =>
        supabase
          .from('menu_categories')
          .select('*')
          .eq('menu_id', menuId)
          .eq('is_available', true)
          .order('display_order', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
    );

    if (catError) {
      logger.error('[MenuQueries] Error fetching categories:', catError);
      return null;
    }

    //  3. Buscar itens de cada categoria
    const categoriesWithItems = await Promise.all(
      (categories || []).map(async (category) => {
        const items = await getMenuItemsByCategory(category.id);
        return {
          ...category,
          // Categoria provada acompanha o item: carrinho/checkout
          // decidem pedibilidade pela mesma SSOT do snapshot.
          items: items.map((item) => ({ ...item, category })),
        };
      }),
    );

    return {
      ...menu,
      categories: categoriesWithItems,
    } as MenuWithCategories;
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return null;
  }
}

//  ============================================================
//  QUERIES - CATEGORIAS
//  ============================================================

/**
 *  Buscar categorias de um menu
 */
export async function getMenuCategories(menuId: string): Promise<MenuCategory[]> {
  try {
    if (!menuId) {
      return [];
    }

    const { data, error } = await fetchAllRows<MenuCategory>((from, to) =>
      supabase
        .from('menu_categories')
        .select('*')
        .eq('menu_id', menuId)
        .eq('is_available', true)
        .order('display_order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );

    if (error) {
      logger.error('[MenuQueries] Error fetching categories:', error);
      return [];
    }

    return (data || []) as MenuCategory[];
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return [];
  }
}

/**
 *  Buscar categoria por ID
 */
export async function getMenuCategory(categoryId: string): Promise<MenuCategory | null> {
  try {
    if (!isValidId(categoryId)) {
      return null;
    }

    const { data, error } = await supabase
      .from('menu_categories')
      .select('*')
      .eq('id', categoryId)
      .eq('is_available', true)
      .maybeSingle();

    if (error) {
      logger.error('[MenuQueries] Error fetching category:', error);
      return null;
    }

    return data as MenuCategory | null;
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return null;
  }
}

//  ============================================================
//  QUERIES - ITENS
//  ============================================================

/**
 *  Buscar itens de uma categoria
 */
export async function getMenuItemsByCategory(
  categoryId: string,
  filters?: MenuItemFilters,
): Promise<MenuItemWithRelations[]> {
  try {
    if (!categoryId) {
      return [];
    }

    // Builder remontado a cada pagina (fetchAllRows): filtros iguais,
    // ordem total display_order+id.
    const { data, error } = await fetchAllRows<MenuItem>((from, to) => {
      let query = supabase
        .from('menu_items')
        .select('*')
        .eq('category_id', categoryId)
        .eq('is_available', true);

      if (filters?.is_featured !== undefined) {
        query = query.eq('is_featured', filters.is_featured);
      }
      if (filters?.is_vegetarian !== undefined) {
        query = query.eq('is_vegetarian', filters.is_vegetarian);
      }
      if (filters?.is_vegan !== undefined) {
        query = query.eq('is_vegan', filters.is_vegan);
      }
      if (filters?.is_gluten_free !== undefined) {
        query = query.eq('is_gluten_free', filters.is_gluten_free);
      }
      if (filters?.is_lactose_free !== undefined) {
        query = query.eq('is_lactose_free', filters.is_lactose_free);
      }

      return query
        .order('display_order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to);
    });

    if (error) {
      logger.error('[MenuQueries] Error fetching items:', error);
      return [];
    }

    //  Carregar relacoes para cada item
    const itemsWithRelations = await Promise.all(
      (data || []).map(async (item) => {
        const [variants, addons] = await Promise.all([
          getMenuItemVariants(item.id),
          getMenuItemAddons(item.id),
        ]);

        return {
          ...withResolvedMenuImage(item),
          variants,
          addons,
        } as MenuItemWithRelations;
      }),
    );

    return itemsWithRelations;
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return [];
  }
}

/**
 *  Buscar item por ID
 */
export async function getMenuItem(itemId: string): Promise<MenuItemWithRelations | null> {
  try {
    if (!isValidId(itemId)) {
      return null;
    }

    const { data, error } = await menuQueriesDb
      .from<MenuItem>('menu_items')
      .select('*')
      .eq('id', itemId)
      .eq('is_available', true)
      .maybeSingle();

    if (error || !data) {
      logger.error('[MenuQueries] Error fetching item:', error);
      return null;
    }

    const [variants, addons] = await Promise.all([
      getMenuItemVariants(itemId),
      getMenuItemAddons(itemId),
    ]);

    return {
      ...withResolvedMenuImage(data),
      variants,
      addons,
    } as MenuItemWithRelations;
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return null;
  }
}

/**
 *  Buscar itens em destaque de um negocio
 */
export async function getFeaturedMenuItems(businessId: string): Promise<MenuItemWithRelations[]> {
  try {
    if (!isValidId(businessId)) {
      return [];
    }

    //  Buscar menus do negocio
    const menus = await getMenusByBusiness(businessId);
    if (!menus.length) return [];

    const menuIds = menus.map((m) => m.id);

    // menu_items nao tem menu_id: o vinculo e via categoria
    // (menu_items.category_id -> menu_categories.menu_id), mesmo padrao de
    // getPublicMenusWithItems.
    const { data: categories, error: categoriesError } =
      await fetchAllRowsInChunks<{ id: string }, string>(menuIds, (chunk, from, to) =>
        menuQueriesDb
          .from<{ id: string }>('menu_categories')
          .select('id')
          .in('menu_id', chunk)
          .eq('is_available', true)
          .order('id', { ascending: true })
          .range(from, to),
      );

    if (categoriesError) {
      // Erro ignorado virava "sem destaques" falso.
      throw new Error(
        categoriesError.message ?? 'Falha ao carregar categorias dos destaques',
      );
    }

    const categoryIds = (categories || []).map((category) => category.id);
    if (!categoryIds.length) return [];

    // Top-10 declarado: cada lote de categorias traz seu top-10 na
    // ordem total e o corte final e refeito sobre a uniao.
    const featuredPages = await Promise.all(
      chunkIds(categoryIds).map((chunk) =>
        menuQueriesDb
          .from<MenuItemRow>('menu_items')
          .select('*')
          .in('category_id', chunk)
          .eq('is_available', true)
          .eq('is_featured', true)
          .order('display_order', { ascending: true })
          .order('id', { ascending: true })
          .limit(10),
      ),
    );
    const featuredError = featuredPages.find((page) => page.error)?.error;
    if (featuredError) {
      logger.error('[MenuQueries] Error fetching featured items:', featuredError);
      throw new Error(featuredError.message ?? 'Falha ao carregar itens em destaque');
    }
    const data = byDisplayOrderThenId(
      featuredPages.flatMap((page) => page.data || []),
    ).slice(0, 10);

    //  Carregar relacoes
    const itemsWithRelations = await Promise.all(
      (data || []).map(async (item) => {
        const [variants, addons] = await Promise.all([
          getMenuItemVariants(item.id),
          getMenuItemAddons(item.id),
        ]);

        return {
          ...withResolvedMenuImage(item),
          variants,
          addons,
        } as MenuItemWithRelations;
      }),
    );

    return itemsWithRelations;
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    throw error;
  }
}

//  ============================================================
//  QUERIES - VARIANTES E ADICIONAIS
//  ============================================================

/**
 *  Buscar variantes de um item
 */
export async function getMenuItemVariants(itemId: string): Promise<MenuItemVariant[]> {
  try {
    if (!isValidId(itemId)) {
      return [];
    }

    const { data, error } = await fetchAllRows<MenuItemVariant>((from, to) =>
      supabase
        .from('menu_item_variants')
        .select('*')
        .eq('item_id', itemId)
        .eq('is_available', true)
        .order('display_order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );

    if (error) {
      logger.error('[MenuQueries] Error fetching variants:', error);
      return [];
    }

    return (data || []) as MenuItemVariant[];
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return [];
  }
}

/**
 *  Buscar adicionais de um item
 */
export async function getMenuItemAddons(itemId: string): Promise<MenuItemAddon[]> {
  try {
    if (!isValidId(itemId)) {
      return [];
    }

    const { data, error } = await fetchAllRows<MenuItemAddon>((from, to) =>
      supabase
        .from('menu_item_addons')
        .select('*')
        .eq('item_id', itemId)
        .eq('is_available', true)
        .order('display_order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );

    if (error) {
      logger.error('[MenuQueries] Error fetching addons:', error);
      return [];
    }

    return (data || []) as MenuItemAddon[];
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return [];
  }
}

//  ============================================================
// Promotion queries
//  ============================================================

/**
 *  Buscar promocoes ativas de um negocio gastronomico.
 *  SSOT: menu_promotions pertence diretamente a business_data via business_id.
 */
export async function getActiveMenuPromotions(businessId: string): Promise<MenuPromotion[]> {
  try {
    if (!isValidId(businessId)) {
      return [];
    }

    const resolvedBusinessId = await resolveGastronomyBusinessId(businessId);
    const now = new Date().toISOString();

    // Fase 2: juncao + applicable_scope sao a verdade; o array
    // applicable_items e so cache de compatibilidade e nao decide
    // o conjunto publico. Exige a migration da fase 1 aplicada
    // antes do deploy deste leitor (coluna/tabela novas).
    const { data, error } = await fetchAllRows<MenuPromotionRowWithItems>(
      (from, to) =>
        supabase
          .from('menu_promotions')
          .select(
            'id, business_id, title, description, discount_type, discount_value, rules, applicable_scope, valid_from, valid_until, is_active, created_at, updated_at, menu_promotion_items(menu_item_id)',
          )
          .eq('business_id', resolvedBusinessId)
          .eq('is_active', true)
          .lte('valid_from', now)
          .gte('valid_until', now)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to) as unknown as PromiseLike<
          ExhaustiveReadResult<MenuPromotionRowWithItems>
        >,
    );

    if (error) {
      logger.error('[MenuQueries] Error fetching promotions:', error);
      return [];
    }

    // Desconto fora do dominio (percentual >100, negativo, NaN, tipo
    // desconhecido) e scope/juncao divergentes reprovam a promocao
    // na leitura publica, sem conjunto adivinhado.
    return ((data || []) as MenuPromotionRowWithItems[])
      .map(mapMenuPromotionRow)
      .filter(
        (promotion): promotion is MenuPromotion =>
          promotion !== null &&
          isMenuPromotionDiscountValid(
            promotion.discount_type,
            promotion.discount_value,
          ),
      );
  } catch (error) {
    logger.error('[MenuQueries] Unexpected error:', error);
    return [];
  }
}

//  ============================================================
// Public catalog queries
//  ============================================================

/**
 *  Buscar catalogo completo de um negocio para exibicao pblica
 */
export async function getPublicMenuCatalog(businessId: string): Promise<{
  business: GastronomyBusiness | null;
  menu: MenuWithCategories | null;
}> {
  try {
    const business = await getGastronomyBusiness(businessId);
    if (!business) {
      return { business: null, menu: null };
    }

    const menus = await getMenusByBusiness(businessId);
    if (!menus.length) {
      return { business, menu: null };
    }

    //  Pegar o primeiro menu ativo (ou o principal)
    const mainMenu = menus[0];
    const menuWithCategories = await getMenuWithCategories(mainMenu.id);

    return {
      business,
      menu: menuWithCategories,
    };
  } catch (error) {
    logger.error('[MenuQueries] Error fetching public catalog:', error);
    throw error;
  }
}

/**
 *  Buscar catalogo de comida por territorio com filtros
 */
export async function getPublicFoodCatalog(params: {
  territoryFilter: import('@/core/location/types').TerritoryFilter;
  searchQuery?: string;
  cuisineType?: string;
  priceRange?: GastronomyBusinessFilters['price_range'];
  deliveryEnabled?: boolean;
  isOpenNow?: boolean;
  sortBy?: string;
}): Promise<PublicGastronomyFoodItem[]> {
  //  Busca informada mas impesquisavel ("%%%") falha fechado: vazio
  //  sem consultar, nunca o catalogo inteiro como se tivesse casado.
  //  O filtro dos itens usa o SSOT acento-insensivel (buildSafeOrILikeFilter),
  //  o mesmo da busca de restaurantes e do gestor de cardapio.
  const itemsSearchFilters = buildSafeOrILikeFilters(
    ['name', 'description'],
    params.searchQuery,
  );
  if (params.searchQuery?.trim() && itemsSearchFilters.length === 0) {
    return [];
  }
  try {
    //  Buscar negocios gastronomicos por territorio. O termo de busca
    //  NAO entra aqui: ele e do prato (ilike nos itens abaixo), nao do
    //  nome/descricao da loja — senao "acai" nao acha o acai da
    //  "Casa Verde" (intersecao loja E prato). Busca por nome de loja
    //  e papel da listagem de restaurantes.
    const filters: GastronomyBusinessFilters = {
      territoryFilter: params.territoryFilter,
      cuisine_type: params.cuisineType,
      price_range: params.priceRange,
      delivery_enabled: params.deliveryEnabled,
      is_open_now: params.isOpenNow,
    };

    const businesses = await getGastronomyBusinesses(filters);

    const operationalBusinesses = businesses.filter(
      (business) => !!business.business_data_id && !!business.slug && !!business.geographic_path,
    );

    if (!operationalBusinesses.length) {
      return [];
    }

    const businessIds = operationalBusinesses.map(
      (business) => business.business_data_id,
    );
    const businessMap = new Map(
      operationalBusinesses.map((business) => [business.business_data_id, business]),
    );

    const { data: menusRaw, error: menusError } = await fetchAllRowsInChunks<
      Menu,
      string
    >(businessIds, (chunk, from, to) =>
      supabase
        .from('menus')
        .select('*')
        .in('business_id', chunk)
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
    const menus = menusRaw ? byDisplayOrderThenId(menusRaw) : menusRaw;

    if (menusError) {
      throw new Error(menusError.message || 'Error fetching public menus');
    }

    if (!menus?.length) {
      return [];
    }

    const menuIds = menus.map((menu) => menu.id);
    const menuMap = new Map(menus.map((menu) => [menu.id, menu]));

    const { data: categoriesRaw, error: categoriesError } =
      await fetchAllRowsInChunks<MenuCategory, string>(menuIds, (chunk, from, to) =>
        supabase
          .from('menu_categories')
          .select('*')
          .in('menu_id', chunk)
          .eq('is_available', true)
          .order('display_order', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      );
    const categories = categoriesRaw
      ? byDisplayOrderThenId(categoriesRaw)
      : categoriesRaw;

    if (categoriesError) {
      throw new Error(categoriesError.message || 'Error fetching public categories');
    }

    if (!categories?.length) {
      return [];
    }

    const categoryIds = categories.map((category) => category.id);
    const categoryMap = new Map(categories.map((category) => [category.id, category]));

    const { data: itemsRaw, error: itemsError } = await fetchAllRowsInChunks<
      MenuItem,
      string
    >(categoryIds, (chunk, from, to) => {
      let itemsQuery = supabase
        .from('menu_items')
        .select('*')
        .in('category_id', chunk)
        .eq('is_available', true);

      // Um .or() por termo: AND entre termos, variante sem acento em
      // cada um (onda300).
      for (const searchFilter of itemsSearchFilters) {
        itemsQuery = itemsQuery.or(searchFilter);
      }

      return itemsQuery
        .order('display_order', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to);
    });
    const items = itemsRaw ? byDisplayOrderThenId(itemsRaw) : itemsRaw;

    if (itemsError) {
      throw new Error(itemsError.message || 'Error fetching public food items');
    }

    const publicItems = (items as MenuItem[] || [])
      .filter((item) => !isMenuItemSoldOut(item))
      .map((item) => {
        const category = categoryMap.get(item.category_id);
        if (!category) return null;

        const menu = menuMap.get(category.menu_id);
        if (!menu) return null;

        const business = businessMap.get(menu.business_id);
        if (!business) return null;

        return mapToPublicFoodItem({
          item: withResolvedMenuImage(item),
          category,
          menu,
          business,
        });
      })
      .filter((item): item is PublicGastronomyFoodItem => item !== null);

    //  Aplicar ordenacao
    switch (params.sortBy) {
      case 'price_asc':
        publicItems.sort((left, right) => left.price - right.price || left.id.localeCompare(right.id));
        break;
      case 'price_desc':
        publicItems.sort((left, right) => right.price - left.price || left.id.localeCompare(right.id));
        break;
      case 'rating':
        publicItems.sort((left, right) => right.business_rating - left.business_rating || left.id.localeCompare(right.id));
        break;
      case 'delivery_time':
        publicItems.sort(
          (left, right) =>
            (left.business_delivery_time_min ?? 999) -
              (right.business_delivery_time_min ?? 999) ||
            left.id.localeCompare(right.id),
        );
        break;
      case 'most_ordered':
      default:
        publicItems.sort((left, right) => right.orders_count - left.orders_count || left.id.localeCompare(right.id));
        break;
    }

    return publicItems;
  } catch (error) {
    // Erro != vazio: catalogo vazio e ausencia real, falha propaga
    // para a tela mostrar erro com retry.
    logger.error('[MenuQueries] Unexpected error fetching public food catalog:', error);
    throw error;
  }
}

/**
 *  Buscar itens para catalogo publico (formato simplificado)
 */
export async function getPublicFoodItems(params: {
  businessId: string;
  categoryId?: string;
  featuredOnly?: boolean;
}): Promise<PublicGastronomyFoodItem[]> {
  try {
    const { businessId, categoryId, featuredOnly } = params;

    const business = await getGastronomyBusiness(businessId);
    if (!business) {
      return [];
    }

    let items: MenuItemWithRelations[] = [];

    if (categoryId) {
      items = await getMenuItemsByCategory(categoryId);
    } else if (featuredOnly) {
      items = await getFeaturedMenuItems(businessId);
    } else {
      //  Buscar todos os itens do negocio (via categorias dos menus:
      //  menu_items nao tem menu_id, o vinculo e category_id)
      const menus = await getMenusByBusiness(businessId);
      const menuIds = menus.map((m) => m.id);

      if (!menuIds.length) return [];

      const { data: categories, error: categoriesError } =
        await fetchAllRowsInChunks<{ id: string }, string>(
          menuIds,
          (chunk, from, to) =>
            menuQueriesDb
              .from<{ id: string }>('menu_categories')
              .select('id')
              .in('menu_id', chunk)
          .eq('is_available', true)
              .order('id', { ascending: true })
              .range(from, to),
        );
      if (categoriesError) {
        throw new Error(
          categoriesError.message ?? 'Falha ao carregar categorias do catalogo',
        );
      }

      // Erro de leitura nao e vitrine vazia: propaga (catch relanca).
      if (categoriesError) {
        throw new Error(
          `[MenuQueries] Error fetching public categories: ${categoriesError.message ?? 'unknown error'}`,
        );
      }

      const categoryIds = (categories || []).map((category) => category.id);
      if (!categoryIds.length) return [];

      const { data: itemsRaw, error: itemsError } = await fetchAllRowsInChunks<
        MenuItemRow,
        string
      >(categoryIds, (chunk, from, to) =>
        menuQueriesDb
          .from<MenuItemRow>('menu_items')
          .select('*')
          .in('category_id', chunk)
          .eq('is_available', true)
          .order('display_order', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      );
      if (itemsError) {
        throw new Error(itemsError.message ?? 'Falha ao carregar itens do catalogo');
      }
      const data = itemsRaw ? byDisplayOrderThenId(itemsRaw) : itemsRaw;

      if (itemsError) {
        throw new Error(
          `[MenuQueries] Error fetching public items: ${itemsError.message ?? 'unknown error'}`,
        );
      }

      if (data) {
        items = await Promise.all(
          data.map(async (item) => {
            const [variants, addons] = await Promise.all([
              getMenuItemVariants(item.id),
              getMenuItemAddons(item.id),
            ]);
            return {
              ...withResolvedMenuImage(item),
              variants,
              addons,
            } as MenuItemWithRelations;
          }),
        );
      }
    }

    if (!items.length) return [];

    // menu_items nao tem menu_id: menu do item e o da categoria
    // (onda295); leitura exaustiva em lotes (onda293).
    const categoryIds = [...new Set(items.map((item) => item.category_id))];
    const categoriesData = await fetchAllRowsInChunks<MenuCategory, string>(
      categoryIds,
      (chunk, from, to) =>
        supabase
          .from('menu_categories')
          .select('*')
          .in('id', chunk)
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (categoriesData.error) {
      throw new Error(
        `[MenuQueries] Error fetching public categories: ${categoriesData.error.message}`,
      );
    }
    const categories = (categoriesData.data || []) as MenuCategory[];
    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const menuIds = [...new Set(categories.map((c) => c.menu_id).filter(Boolean))];
    const menusData = await fetchAllRowsInChunks<Menu, string>(
      menuIds,
      (chunk, from, to) =>
        supabase
          .from('menus')
          .select('*')
          .in('id', chunk)
          .order('id', { ascending: true })
          .range(from, to),
    );
    if (menusData.error) {
      throw new Error(
        `[MenuQueries] Error fetching public menus: ${menusData.error.message}`,
      );
    }

    const menuMap = new Map(
      (menusData.data || []).map((m) => [m.id, m as Menu]),
    );

    const result: PublicGastronomyFoodItem[] = items
      .filter((item) => !isMenuItemSoldOut(item))
      .map((item) => {
        const category = categoryMap.get(item.category_id);
        if (!category) return null;

        const menu = menuMap.get(category.menu_id);
        if (!menu) return null;

        return mapToPublicFoodItem({
          item: withResolvedMenuImage(item),
          category,
          menu,
          business,
        });
      })
      .filter((item): item is PublicGastronomyFoodItem => item !== null);

    return result;
  } catch (error) {
    // Erro != vazio: nao disfarcar falha de leitura como vitrine sem
    // pratos. Quem chama decide o estado de erro; [] e so para negocio
    // inexistente ou cardapio realmente vazio.
    logger.error('[MenuQueries] Error fetching public items:', error);
    throw error;
  }
}

/**
 *  Buscar uso atual dos recursos de cardpio para o dashboard.
 */
export async function getMenuUsageStats(businessId: string): Promise<{
  currentMenuItems: number;
  currentImages: number;
  currentPromotions: number;
}> {
  try {
    if (!isValidId(businessId)) {
      return {
        currentMenuItems: 0,
        currentImages: 0,
        currentPromotions: 0,
      };
    }

    const resolvedBusinessId = await resolveGastronomyBusinessId(businessId);
    const menus = await getMenusByBusiness(resolvedBusinessId);
    const menuIds = menus.map((menu) => menu.id);
    if (!menuIds.length) {
      return {
        currentMenuItems: 0,
        currentImages: 0,
        currentPromotions: 0,
      };
    }

    const now = new Date().toISOString();

    // Itens contam pelas categorias dos menus (menu_items nao tem menu_id).
    // Categorias truncadas no teto subcontavam o uso: leitura exaustiva
    // e contagem exata somada por lote de ids (URL nao estoura).
    const { data: quotaCategories, error: quotaCategoriesError } =
      await fetchAllRowsInChunks<{ id: string }, string>(
        menuIds,
        (chunk, from, to) =>
          menuQueriesDb
            .from<{ id: string }>('menu_categories')
            .select('id')
            .in('menu_id', chunk)
            .order('id', { ascending: true })
            .range(from, to),
      );
    if (quotaCategoriesError) {
      throw new Error(
        quotaCategoriesError.message ?? 'Falha ao contar uso do cardapio',
      );
    }
    const quotaCategoryIds = (quotaCategories || []).map((category) => category.id);

    const countItems = async (withImageOnly: boolean): Promise<number> => {
      let total = 0;
      for (const chunk of chunkIds(quotaCategoryIds)) {
        let countQuery = menuQueriesDb
          .from<{ id: string }>('menu_items')
          .select('*', { count: 'exact', head: true })
          .in('category_id', chunk)
          .eq('is_available', true);
        if (withImageOnly) {
          countQuery = countQuery.not('image_url', 'is', null);
        }
        const { count, error } = await countQuery;
        if (error || count === null || count === undefined) {
          // Contagem ilegivel nao e uso zero.
          throw new Error(error?.message ?? 'Falha ao contar itens do cardapio');
        }
        total += count;
      }
      return total;
    };

    const [currentMenuItems, currentImages, promotionsCountResult] =
      await Promise.all([
        countItems(false),
        countItems(true),
        menuQueriesDb
          .from<{ id: string }>('menu_promotions')
          .select('*', { count: 'exact', head: true })
          .eq('business_id', resolvedBusinessId)
          .eq('is_active', true)
          .lte('valid_from', now)
          .gte('valid_until', now),
      ]);

    if (
      promotionsCountResult.error ||
      promotionsCountResult.count === null ||
      promotionsCountResult.count === undefined
    ) {
      throw new Error(
        promotionsCountResult.error?.message ??
          'Falha ao contar promocoes do cardapio',
      );
    }

    return {
      currentMenuItems,
      currentImages,
      currentPromotions: promotionsCountResult.count,
    };
  } catch (error) {
    // Uso desconhecido nao e uso zero: dashboard mostra erro + retry.
    logger.error('[MenuQueries] Unexpected error getting menu usage stats:', error);
    throw error;
  }
}
