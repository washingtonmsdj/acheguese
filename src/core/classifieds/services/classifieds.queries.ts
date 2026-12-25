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
import {
  buildSafeOrILikeFilter,
  sanitizeForILike,
} from "@/shared/utils/sqlSanitization";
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
};

type ClassifiedQuery = PromiseLike<ClassifiedQueryPayload> & {
  eq(column: string, value: unknown): ClassifiedQuery;
  in(column: string, values: string[]): ClassifiedQuery;
  or(filters: string): ClassifiedQuery;
  order(column: string, options?: { ascending?: boolean }): ClassifiedQuery;
  range(from: number, to: number): ClassifiedQuery;
  select(columns?: string): ClassifiedQuery;
};

/**
 * Leitura exaustiva paginada (onda 288B): select sem range e truncado
 * em silencio pelo teto do PostgREST (1000 linhas) — a listagem e os
 * filtros cliente operavam sobre um subconjunto fingindo total, e a
 * resolucao de slug nao achava anuncio alem do teto (404 falso).
 * Pagina com range ate esgotar, mesmo padrao da fila admin (onda 281).
 * Erro em qualquer pagina lanca: parcial nunca e apresentado como
 * total. Quem chama precisa de ordem estavel entre paginas.
 */
const CLASSIFIEDS_EXHAUSTIVE_PAGE_SIZE = 1000;

async function fetchAllClassifiedRows<T>(
  buildPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: ErrorLike | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += CLASSIFIEDS_EXHAUSTIVE_PAGE_SIZE) {
    const { data, error } = await buildPage(
      from,
      from + CLASSIFIEDS_EXHAUSTIVE_PAGE_SIZE - 1,
    );
    if (error) throw error;
    if (!Array.isArray(data)) {
      throw new Error(
        "[ClassifiedsQueries] Resposta inválida ao listar classificados: esperado array",
      );
    }
    const page = data;
    rows.push(...page);
    if (page.length < CLASSIFIEDS_EXHAUSTIVE_PAGE_SIZE) break;
  }
  return rows;
}

//  ============================================================
//  QUERIES - LISTAGEM E BUSCA
//  ============================================================

/**
 *  Busca bairros com anncios ativos por cidade.
 */
export async function getNeighborhoodsWithClassifieds(
  cityId: string,
): Promise<NeighborhoodWithClassifiedCount[]> {
  // Contagem exaustiva: sem paginar, cidade com mais de 1000 anuncios
  // subcontava bairros e escondia os alem do teto do filtro.
  let data: NeighborhoodClassifiedRow[];
  try {
    data = await fetchAllClassifiedRows<NeighborhoodClassifiedRow>(
      (from, to) =>
        supabase
          .from("classifieds")
          .select("location_id, locations!inner(id, name, slug, parent_id)")
          .eq("is_active", true)
          .eq("status", CLASSIFIED_STATUS.ACTIVE)
          .eq("locations.parent_id", cityId)
          .order("id", { ascending: true })
          .range(from, to) as PromiseLike<{
          data: NeighborhoodClassifiedRow[] | null;
          error: ErrorLike | null;
        }>,
    );
  } catch (error) {
    logger.error("Error fetching neighborhoods with classifieds:", error);
    throw error;
  }

  if (data.length === 0) {
    return [];
  }

  const countMap = new Map<string, { name: string; slug: string; count: number }>();

  data.forEach((item) => {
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
export async function getAllClassifieds(
  filter?: TerritoryFilter,
): Promise<ClassifiedData[]> {
  try {
    //  HIERRQUICO - Resolve descendentes antes de aplicar filtro
    let resolvedFilter = filter;
    let parentCityId: string | null = null;

    if (filter?.scope === "location") {
      // Fail-closed (erro != vazio): falha de expansão ou da leitura da
      // location propaga p/ estado de erro/retry do consumidor. Degradar
      // em silêncio p/ exact match (ou perder reach='city' da cidade-pai)
      // apresentaria lista incompleta como resultado real. Exact match
      // só p/ lista de descendentes genuinamente vazia.
      const descendantIds =
        await LocationHierarchyReadService.getDescendantIds(filter.location_id);

      const { location } = await locationService.getLocationById({
        id: filter.location_id,
      });

      if (location.type === "district" && location.parent_id) {
        parentCityId = location.parent_id;
      }

      if (descendantIds.length > 0) {
        resolvedFilter = {
          scope: "group",
          location_ids: descendantIds,
        };
      } else if (parentCityId) {
        // Distrito sem descendentes ainda herda reach='city' da cidade-pai.
        resolvedFilter = {
          scope: "group",
          location_ids: [filter.location_id],
        };
      }
    }

    //  Leitura exaustiva paginada (onda 288B): a query e reconstruida
    //  por pagina; ordem created_at desc + id asc e estavel entre
    //  paginas (empate de created_at nao duplica nem pula anuncio).
    const data = await fetchAllClassifiedRows<ClassifiedReadRow>(
      (from, to) => {
        let query = supabase
          .from("classifieds")
          .select(CLASSIFIED_READ_SELECT)
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true }) as unknown as ClassifiedQuery;

        //  Aplica filtro resolvido (se scope !== 'none', aplica filtro)
        if (resolvedFilter && resolvedFilter.scope !== "none") {
          //  NOVIDADE: Busca anncios locais + anncios com alcance maior
          if (resolvedFilter.scope === "group") {
            //  Anncios do bairro/cidade OU anncios com reach='city' da cidade pai
            if (parentCityId) {
              //  Estamos em um bairro: incluir anncios do bairro + anncios com reach='city' da cidade
              query = query.or(
                `location_id.in.(${resolvedFilter.location_ids.map(sanitizeForILike).filter(Boolean).join(",")}),and(location_id.eq.${sanitizeForILike(parentCityId)},reach.eq.city)`,
              );
            } else {
              //  Estamos em uma cidade: apenas anncios da cidade e descendentes
              query = query.in("location_id", resolvedFilter.location_ids);
            }
          } else {
            query = applyTerritoryFilter(query, resolvedFilter);
          }
        }

        return query.range(from, to);
      },
    );

    return data.map(mapClassifiedReadModel);
  } catch (error) {
    logger.error("Error in getAllClassifieds:", error);
    trackError(error as Error, {
      component: "ClassifiedsQueries",
      action: "getAllClassifieds",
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
    // Onda 298B: busca publica exige status ACTIVE (291B) —
    // vendido/pausado/pending/rejected mantem is_active=true
    // (mutations so mudam status) e vazava na busca global.
    let dbQuery = supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .eq("is_active", true)
      .eq("status", CLASSIFIED_STATUS.ACTIVE)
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
    // Onda 279: erro nao e busca vazia. Quem chama decide a degradacao
    // (o provider federado isola o bucket; a UI mostra erro), igual as
    // queries irmas getAll/getByCategory/getUserClassifieds.
    logger.error("Error in searchClassifieds:", error);
    trackError(error as Error, {
      component: "ClassifiedsQueries",
      action: "searchClassifieds",
    });
    throw error;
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
    // Onda 291B: leitura publica exaustiva (sem teto silencioso de
    // 1000) e status honesto — vendido/inativo/rejeitado mantem
    // is_active=true (mutations so mudam status), entao o filtro
    // publico exige status ACTIVE, igual bairros/mapa.
    const rows = await fetchAllClassifiedRows<ClassifiedReadRow>((from, to) =>
      supabase
        .from("classifieds")
        .select(CLASSIFIED_READ_SELECT)
        .eq("category", category)
        .eq("is_active", true)
        .eq("status", CLASSIFIED_STATUS.ACTIVE)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to) as unknown as PromiseLike<{
        data: ClassifiedReadRow[] | null;
        error: ErrorLike | null;
      }>,
    );

    return rows.map(mapClassifiedReadModel);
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
    // Onda 291B: exaustiva paginada — a contagem do ecossistema
    // (useEcosystemSummary) nao pode parar no teto de 1000. Sem
    // filtro de status: e a lista do proprio dono, todos os status.
    const rows = await fetchAllClassifiedRows<ClassifiedReadRow>((from, to) =>
      supabase
        .from("classifieds")
        .select(CLASSIFIED_READ_SELECT)
        .eq("seller_id", userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to) as unknown as PromiseLike<{
        data: ClassifiedReadRow[] | null;
        error: ErrorLike | null;
      }>,
    );

    return rows.map(mapClassifiedReadModel);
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
    // Onda 291B: idem categoria — exaustiva + status ACTIVE (a
    // pagina do vendedor apresenta a lista como anuncios ativos;
    // vendido com is_active=true inflava a contagem).
    const rows = await fetchAllClassifiedRows<ClassifiedReadRow>((from, to) =>
      supabase
        .from("classifieds")
        .select(CLASSIFIED_READ_SELECT)
        .eq("seller_id", sellerId)
        .eq("is_active", true)
        .eq("status", CLASSIFIED_STATUS.ACTIVE)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to) as unknown as PromiseLike<{
        data: ClassifiedReadRow[] | null;
        error: ErrorLike | null;
      }>,
    );

    return rows.map(mapClassifiedReadModel);
  } catch (error) {
    // Onda 279: erro nao e "vendedor sem anuncios" (nem perfil
    // inexistente na pagina do vendedor): propaga pro react-query.
    logger.error("Error in getClassifiedsBySeller:", error);
    throw error;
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
      // Onda 280: erro nao e zero anuncios (irmaos admin ja lancam;
      // landing degrada explicito via allSettled).
      throw error;
    }

    return count || 0;
  } catch (error) {
    logger.error("Error getting classifieds count", error as Error, {
      service: "ClassifiedsQueries",
      method: "getTotalClassifiedsCount",
    });
    throw error;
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
    // Onda 298B: recentes e vitrine publica (landing) — sem
    // filtro, pending/rejected/vendido recem-criado entrava em
    // destaque. Mesmo criterio publico da 291B: is_active +
    // status ACTIVE. Erro propaga (erro != "nenhum anuncio");
    // o consumidor da landing ja trata a falha.
    const { data, error } = await supabase
      .from("classifieds")
      .select(CLASSIFIED_READ_SELECT)
      .eq("is_active", true)
      .eq("status", CLASSIFIED_STATUS.ACTIVE)
      .order("created_at", { ascending: false })
      .limit(safeLimit);

    if (error) {
      logger.error("Error getting recent classifieds", error, {
        service: "ClassifiedsQueries",
        method: "getRecentClassifieds",
        limit,
      });
      // Onda 280: erro nao e "nenhum anuncio recente".
      throw error;
    }

    return ((data || []) as ClassifiedReadRow[]).map(mapClassifiedReadModel);
  } catch (error) {
    logger.error("Error getting recent classifieds", error as Error, {
      service: "ClassifiedsQueries",
      method: "getRecentClassifieds",
      limit,
    });
    throw error;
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
      throw error;
    }

    return count || 0;
  } catch (error) {
    logger.error("Error getting classifieds in period", error as Error, {
      service: "ClassifiedsQueries",
      method: "getClassifiedsCreatedInPeriod",
    });
    throw error;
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
    //  Busca todos classificados ativos (reutiliza filtro territorial).
    //  getAllClassifieds e amplo de proposito (detalhe do dono alcanca
    //  vendido/pending), mas esta vitrine promete "anuncios ativos":
    //  vendido/pausado/pending/rejected mantem is_active=true
    //  (mutations so mudam status), entao o corte publico e o status.
    //  Sem ele, vendedor so com rejeitado aparecia na lista,
    //  active_ads_count contava nao-ativos e featured_ads os exibia.
    const allAds = (await getAllClassifieds(filter)).filter(
      (ad) => ad.status === CLASSIFIED_STATUS.ACTIVE,
    );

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
    // Onda 279: erro nao e "nenhum vendedor na regiao": propaga.
    logger.error("Error in getSellersWithAds:", error);
    throw error;
  }
}
