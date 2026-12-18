/**
 *  CLASSIFIEDS QUERIES - SSOT Read Model
 *
 *  Todas as operacoes de leitura para classificados.
 *  Sem side effects, sem mutations.
 *
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { trackError } from "@/shared/utils/errorTracking";
import { applyTerritoryFilter, LocationHierarchyReadService } from "@/core/location";
import { LocationService } from "@/core/location/services/LocationService";
import { createLocationRepository } from "@/core/location/repositories/createLocationRepository";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";
import type { TerritoryFilter } from "@/core/location/types";
import type {
  ClassifiedData,
  NeighborhoodWithClassifiedCount,
  SellerWithAds,
} from "./types";
import {
  CLASSIFIED_READ_SELECT,
  mapClassifiedReadModel,
  type ClassifiedReadRow,
} from "./classifieds.read-model";
import { CLASSIFIED_STATUS } from "../constants/statuses";
import { CLASSIFIED_QUERY_LIMITS } from "../constants/query-limits";
import { normalizeClassifiedQueryLimit } from "./classifiedPagination";
import {
  buildRelatedPage,
  type RelatedPage,
} from "@/shared/utils/relatedPagination";

//  Instancia do LocationService com repositorio
const locationService = new LocationService(createLocationRepository());

type NeighborhoodLocationRow = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
};

type NeighborhoodClassifiedRow = {
  location_id: string;
  locations: NeighborhoodLocationRow | null;
};

type ErrorLike = {
  code?: string | null;
  message?: string | null;
};

type ClassifiedQueryPayload = {
  data: ClassifiedReadRow[] | null;
  error: ErrorLike | null;
  count?: number | null;
};

type ClassifiedQuery = PromiseLike<ClassifiedQueryPayload> & {
  eq(column: string, value: unknown): ClassifiedQuery;
  neq(column: string, value: unknown): ClassifiedQuery;
  in(column: string, values: string[]): ClassifiedQuery;
  or(filters: string): ClassifiedQuery;
  order(column: string, options?: { ascending?: boolean }): ClassifiedQuery;
  limit(count: number): ClassifiedQuery;
  select(
    columns?: string,
    options?: { count?: "exact"; head?: boolean },
  ): ClassifiedQuery;
};

//  ============================================================
//  QUERIES - LISTAGEM E BUSCA
//  ============================================================

/**
 *  Busca bairros com anncios ativos por cidade.
 */
export async function getNeighborhoodsWithClassifieds(
  cityId: string,
): Promise<NeighborhoodWithClassifiedCount[]> {
  const { data, error } = await supabase
    .from("classifieds")
    .select("location_id, locations!inner(id, name, slug, parent_id)")
    .eq("is_active", true)
    .eq("status", CLASSIFIED_STATUS.ACTIVE)
    .eq("locations.parent_id", cityId);

  if (error) {
    logger.error("Error fetching neighborhoods with classifieds:", error);
    throw error;
  }

  if (!data || data.length === 0) {
    return [];
  }

  const countMap = new Map<string, { name: string; slug: string; count: number }>();

  (data as NeighborhoodClassifiedRow[]).forEach((item) => {
    const location = item.locations;
    if (!location) return;

    const existing = countMap.get(location.id);
    if (existing) {
      existing.count += 1;
    } else {
      countMap.set(location.id, {
        name: location.name,
        slug: location.slug,
        count: 1,
      });
    }
  });

  return Array.from(countMap.entries())
    .map(([id, location]) => ({
      location_id: id,
      location_name: location.name,
      location_slug: location.slug,
      count: location.count,
    }))
    .sort((a, b) => b.count - a.count);
}

/**
 *  Busca todos os classificados ativos, com filtro territorial opcional.
 *
 *  @param filter - TerritoryFilter cannico.
 *  scope: 'location' .eq('location_id', id) + descendentes (hierrquico) + anncios globais
 *  scope: 'group' .in('location_id', ids) + anncios globais
 *  scope: 'none' sem filtro territorial (retorna todos)
 *
 *  SSOT: Inclui anncios com reach='city' ou 'state' quando aplicvel
 */
/**
 * Aplica o filtro territorial canônico (descendentes + reach da cidade
 * pai) a uma query de classificados. SSOT compartilhado por
 * getAllClassifieds e getRelatedClassifiedsPage (onda 282) — mesma
 * semântica, sem duplicar a expansão hierárquica.
 */
// NOTA: resolver e aplicar são separados de propósito — o builder do
// Supabase é thenable; devolvê-lo de função async executaria a query
// no await (desembrulho de Promise), antes dos filtros seguintes.
async function resolveClassifiedTerritoryFilter(
  filter?: TerritoryFilter,
): Promise<{ resolvedFilter?: TerritoryFilter; parentCityId: string | null }> {
  let resolvedFilter = filter;
  let parentCityId: string | null = null;

  if (filter?.scope === "location") {
    let descendantIds: string[] = [];

    //  SSOT - Expansao ID-only pelo owner canonico de Location.
    try {
      descendantIds =
        await LocationHierarchyReadService.getDescendantIds(filter.location_id);
    } catch (error) {
      logger.warn(
        "[ClassifiedsQueries] Failed to expand territory; using exact location filter",
        { location_id: filter.location_id, error },
      );
    }

    //  SSOT - Busca informaes da location via LocationService
    try {
      const { location } = await locationService.getLocationById({
        id: filter.location_id,
      });

      if (location.type === "district" && location.parent_id) {
        parentCityId = location.parent_id;
      }
    } catch (error) {
      logger.error(
        "[ClassifiedsQueries] Failed to get location info",
        error as Error,
        { location_id: filter.location_id },
      );
    }

    if (descendantIds.length > 0) {
      //  Converte para scope='group' com array de IDs
      resolvedFilter = {
        scope: "group",
        location_ids: descendantIds,
      };
    }
    //  Se erro, mantm filter original (exact match)
  }

  return { resolvedFilter, parentCityId };
}

function applyResolvedClassifiedTerritoryFilter(
  query: ClassifiedQuery,
  resolved: { resolvedFilter?: TerritoryFilter; parentCityId: string | null },
): ClassifiedQuery {
  const { resolvedFilter, parentCityId } = resolved;
  //  Aplica filtro resolvido (se scope !== 'none', aplica filtro)
  if (resolvedFilter && resolvedFilter.scope !== "none") {
    //  NOVIDADE: Busca anncios locais + anncios com alcance maior
    if (resolvedFilter.scope === "group") {
      //  Anncios do bairro/cidade OU anncios com reach='city' da cidade pai
      if (parentCityId) {
        //  Estamos em um bairro: incluir anncios do bairro + anncios com reach='city' da cidade
        return query.or(
          `location_id.in.(${resolvedFilter.location_ids.join(",")}),and(location_id.eq.${parentCityId},reach.eq.city)`,
        );
      }
      //  Estamos em uma cidade: apenas anncios da cidade e descendentes
      return query.in("location_id", resolvedFilter.location_ids);
    }
    return applyTerritoryFilter(query, resolvedFilter) as ClassifiedQuery;
  }

  return query;
}

export async function getAllClassifieds(
  filter?: TerritoryFilter,
): Promise<ClassifiedData[]> {
  try {
    const baseQuery = supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .eq("is_active", true)
      .order("created_at", { ascending: false }) as unknown as ClassifiedQuery;

    const query = applyResolvedClassifiedTerritoryFilter(
      baseQuery,
      await resolveClassifiedTerritoryFilter(filter),
    );
    const { data, error } = await query;

    if (error) {
      logger.error("Error fetching classifieds:", error);
      throw error;
    }

    return (data || []).map(mapClassifiedReadModel);
  } catch (error) {
    logger.error("Error in getAllClassifieds:", error);
    trackError(error as Error, {
      component: "ClassifiedsQueries",
      action: "getAllClassifieds",
    });
    throw error;
  }
}

export interface RelatedClassifiedsCursor {
  createdAt: string;
  id: string;
}

export type RelatedClassifiedsPage = RelatedPage<
  ClassifiedData,
  RelatedClassifiedsCursor
>;

const RELATED_CURSOR_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const RELATED_CURSOR_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;

function assertValidRelatedCursor(
  cursor: RelatedClassifiedsCursor,
): RelatedClassifiedsCursor {
  if (
    !RELATED_CURSOR_ID_PATTERN.test(cursor.id) ||
    !RELATED_CURSOR_TIMESTAMP_PATTERN.test(cursor.createdAt) ||
    Number.isNaN(Date.parse(cursor.createdAt))
  ) {
    throw new Error("Cursor de anúncios relacionados inválido");
  }
  return cursor;
}

/**
 * Onda 282 — anúncios relacionados paginados além do teto de exibição.
 *
 * Antes o detalhe baixava TODOS os classificados do território,
 * filtrava a categoria no cliente e cortava em slice(0, 4): sem total,
 * sem carregar mais e com erro engolido como lista vazia. Agora a
 * categoria/exclusão vão para a query, a ordem (created_at desc,
 * id desc) é estável para cursor keyset, o count exact da primeira
 * página é o total honesto e erro de leitura LANÇA (erro ≠ vazio).
 */
export async function getRelatedClassifiedsPage(options: {
  category?: string | null;
  excludeId?: string | null;
  filter?: TerritoryFilter;
  cursor?: RelatedClassifiedsCursor | null;
  limit?: number;
}): Promise<RelatedClassifiedsPage> {
  const category = options.category?.trim();
  if (!category) {
    return { items: [], total: 0, nextCursor: null, hasMore: false };
  }

  const pageSize = normalizeClassifiedQueryLimit(
    options.limit,
    CLASSIFIED_QUERY_LIMITS.RELATED_DEFAULT_LIMIT,
  );
  const cursor = options.cursor
    ? assertValidRelatedCursor(options.cursor)
    : null;

  try {
    let query = supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT, { count: "exact" })
      .eq("is_active", true)
      .eq("category", category) as unknown as ClassifiedQuery;

    if (options.excludeId) {
      query = query.neq("id", options.excludeId);
    }

    query = applyResolvedClassifiedTerritoryFilter(
      query,
      await resolveClassifiedTerritoryFilter(options.filter),
    );

    if (cursor) {
      query = query.or(
        `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
      );
    }

    const { data, error, count } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(pageSize + 1);

    if (error) {
      logger.error("Error fetching related classifieds:", error);
      throw error;
    }

    const mapped = (data || []).map(mapClassifiedReadModel);
    return buildRelatedPage(mapped, pageSize, count, (item) => ({
      createdAt: item.created_at,
      id: item.id,
    }));
  } catch (error) {
    logger.error("Error in getRelatedClassifiedsPage:", error);
    trackError(error as Error, {
      component: "ClassifiedsQueries",
      action: "getRelatedClassifiedsPage",
    });
    throw error;
  }
}

export async function searchClassifieds(
  query: string,
  options: {
    filter?: TerritoryFilter;
    limit?: number;
  } = {},
): Promise<ClassifiedData[]> {
  const searchFilter = buildSafeOrILikeFilter(
    ["title", "description", "category"],
    query,
  );
  if (!searchFilter) return [];

  try {
    let dbQuery = supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .eq("is_active", true)
      .or(searchFilter)
      .order("created_at", { ascending: false })
      .limit(
        normalizeClassifiedQueryLimit(options.limit, CLASSIFIED_QUERY_LIMITS.SEARCH_DEFAULT_LIMIT),
      ) as unknown as ClassifiedQuery;

    if (options.filter && options.filter.scope !== "none") {
      dbQuery = applyTerritoryFilter(dbQuery, options.filter) as ClassifiedQuery;
    }

    const { data, error } = await dbQuery;
    if (error) throw error;

    return (data || []).map(mapClassifiedReadModel);
  } catch (error) {
    logger.error("Error in searchClassifieds:", error);
    trackError(error as Error, {
      component: "ClassifiedsQueries",
      action: "searchClassifieds",
    });
    return [];
  }
}

/**
 *  Busca um classificado por ID
 */
export async function getClassifiedById(id: string): Promise<ClassifiedData | null> {
  try {
    const { data, error } = await supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .eq("id", id)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return null; // Not found
      }
      logger.error("Error fetching classified:", error);
      throw error;
    }

    return mapClassifiedReadModel(data as ClassifiedReadRow);
  } catch (error) {
    logger.error("Error in getClassifiedById:", error);
    trackError(error as Error, {
      component: "ClassifiedsQueries",
      action: "getClassifiedById",
    });
    throw error;
  }
}

/**
 *  Busca classificados por categoria
 */
export async function getClassifiedsByCategory(category: string): Promise<ClassifiedData[]> {
  try {
    const { data, error } = await supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .eq("category", category)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("Error fetching classifieds by category:", error);
      throw error;
    }

    return ((data || []) as ClassifiedReadRow[]).map(mapClassifiedReadModel);
  } catch (error) {
    logger.error("Error in getClassifiedsByCategory:", error);
    trackError(error as Error, {
      component: "ClassifiedsQueries",
      action: "getClassifiedsByCategory",
    });
    throw error;
  }
}

/**
 *  Busca classificados do usurio
 */
export async function getUserClassifieds(userId: string): Promise<ClassifiedData[]> {
  try {
    const { data, error } = await supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .eq("seller_id", userId)
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("Error fetching user classifieds:", error);
      throw error;
    }

    return ((data || []) as ClassifiedReadRow[]).map(mapClassifiedReadModel);
  } catch (error) {
    logger.error("Error in getUserClassifieds:", error);
    trackError(error as Error, {
      component: "ClassifiedsQueries",
      action: "getUserClassifieds",
    });
    throw error;
  }
}

/**
 *  Busca classificados de um vendedor especfico
 */
export async function getClassifiedsBySeller(sellerId: string): Promise<ClassifiedData[]> {
  try {
    const { data, error } = await supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .eq("seller_id", sellerId)
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("Error fetching classifieds by seller:", error);
      throw error;
    }

    return ((data || []) as ClassifiedReadRow[]).map(mapClassifiedReadModel);
  } catch (error) {
    logger.error("Error in getClassifiedsBySeller:", error);
    return [];
  }
}

//  ============================================================
//  QUERIES - Estatisticas ADMINISTRATIVAS
//  ============================================================

/**
 *  OBTER CONTAGEM TOTAL DE CLASSIFICADOS
 *  SSOT para contagem de classificados no dashboard admin
 */
export async function getTotalClassifiedsCount(): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("classifieds")
      .select("*", { count: "exact", head: true });

    if (error) {
      logger.error("Error getting classifieds count", error, {
        service: "ClassifiedsQueries",
        method: "getTotalClassifiedsCount",
      });
      return 0;
    }

    return count || 0;
  } catch (error) {
    logger.error("Error getting classifieds count", error as Error, {
      service: "ClassifiedsQueries",
      method: "getTotalClassifiedsCount",
    });
    return 0;
  }
}

/**
 *  OBTER CLASSIFICADOS RECENTES
 *  SSOT para atividade recente de classificados
 */
export async function getRecentClassifieds(
  limit: number = CLASSIFIED_QUERY_LIMITS.RECENT_DEFAULT_LIMIT,
): Promise<ClassifiedData[]> {
  const safeLimit = normalizeClassifiedQueryLimit(limit, CLASSIFIED_QUERY_LIMITS.RECENT_DEFAULT_LIMIT);
  try {
    const { data, error } = await supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .order("created_at", { ascending: false })
      .limit(safeLimit);

    if (error) {
      logger.error("Error getting recent classifieds", error, {
        service: "ClassifiedsQueries",
        method: "getRecentClassifieds",
        limit,
      });
      return [];
    }

    return ((data || []) as ClassifiedReadRow[]).map(mapClassifiedReadModel);
  } catch (error) {
    logger.error("Error getting recent classifieds", error as Error, {
      service: "ClassifiedsQueries",
      method: "getRecentClassifieds",
      limit,
    });
    return [];
  }
}

/**
 *  OBTER CLASSIFICADOS CRIADOS EM UM PERODO
 *  SSOT para atividade de classificados por perodo
 */
export async function getClassifiedsCreatedInPeriod(
  startDate: Date,
  endDate: Date,
): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("classifieds")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startDate.toISOString())
      .lte("created_at", endDate.toISOString());

    if (error) {
      logger.error("Error getting classifieds in period", error, {
        service: "ClassifiedsQueries",
        method: "getClassifiedsCreatedInPeriod",
      });
      return 0;
    }

    return count || 0;
  } catch (error) {
    logger.error("Error getting classifieds in period", error as Error, {
      service: "ClassifiedsQueries",
      method: "getClassifiedsCreatedInPeriod",
    });
    return 0;
  }
}

//  ============================================================
//  QUERIES - VENDEDORES
//  ============================================================

/**
 *  Lista vendedores com contagem de anncios ativos
 */
export async function getSellersWithAds(
  filter?: TerritoryFilter,
): Promise<SellerWithAds[]> {
  try {
    //  Busca todos classificados ativos (reutiliza filtro territorial)
    const allAds = await getAllClassifieds(filter);

    //  Agrupa por vendedor
    const sellerMap = new Map<
      string,
      {
        id: string;
        name: string;
        avatar_url: string | null;
        territory_name: string;
        ads: ClassifiedData[];
      }
    >();

    for (const ad of allAds) {
      if (!ad.seller_id) continue;
      if (!sellerMap.has(ad.seller_id)) {
        sellerMap.set(ad.seller_id, {
          id: ad.seller_id,
          name: ad.seller_name || "Vendedor",
          avatar_url: ad.seller_avatar || null,
          territory_name: ad.territory.name,
          ads: [],
        });
      }
      sellerMap.get(ad.seller_id)!.ads.push(ad);
    }

    return Array.from(sellerMap.values())
      .map((seller) => ({
        id: seller.id,
        name: seller.name,
        avatar_url: seller.avatar_url,
        territory_name: seller.territory_name,
        active_ads_count: seller.ads.length,
        featured_ads: seller.ads.slice(0, 3),
      }))
      .sort((a, b) => b.active_ads_count - a.active_ads_count);
  } catch (error) {
    logger.error("Error in getSellersWithAds:", error);
    return [];
  }
}
