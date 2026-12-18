/**
 * POSTS TERRITORIAL FEED QUERIES - SSOT
 */

import { supabase } from "@/integrations/supabase";
import { createLocationRepository } from "@/core/location/repositories/createLocationRepository";
import { LocationStatus, LocationType } from "@/core/location/types";
import { logger } from "@/shared/utils/logger";
import { trackError } from "@/shared/utils/errorTracking";
import { PAGINATION } from "@/shared/constants";
import type { FeedParams, FeedResult, Post } from "../types";
import { PostError } from "../types";
import { hasTechnicalSeedMarker } from "../utils/publicPostContent";
import {
  decodePostFeedCursor,
  encodePostFeedCursor,
  postFeedKeysetFilter,
} from "./postFeedCursor";

/**
 * Expansao territorial do feed delegada ao owner core/location (SSOT):
 * findByIds (lotes de 500) resolve os ids pedidos e findActiveChildren
 * pagina os distritos ativos da cidade por completo (>1000 nao trunca).
 * Erro de leitura lanca (erro != feed vazio/parcial), preservando a
 * semantica PostError ja presente na main.
 */
function toPostError(e: unknown): PostError {
  const details = (e as { details?: { dbCode?: string } })?.details;
  const message = e instanceof Error ? e.message : "FETCH_FAILED";
  return new PostError(message, details?.dbCode || "FETCH_FAILED");
}

function locationRepository() {
  const repo = createLocationRepository();
  if (!repo.findByIds || !repo.findActiveChildren) {
    throw new Error(
      "Repositorio de locations sem findByIds/findActiveChildren: nao expandir territorio do feed fora do owner core/location.",
    );
  }
  return repo as Required<
    Pick<typeof repo, "findByIds" | "findActiveChildren">
  >;
}

async function expandFeedLocationIds(locationIds: string[]): Promise<string[]> {
  const uniqueIds = [...new Set(locationIds)];
  const requestedIds = uniqueIds.slice(0, PAGINATION.LARGE_LIMIT);
  if (requestedIds.length === 0) return [];
  if (uniqueIds.length > requestedIds.length) {
    logger.warn("[posts.queries] Feed location ids truncated:", {
      requested: uniqueIds.length,
      kept: requestedIds.length,
    });
  }

  const repo = locationRepository();
  const locations = await repo.findByIds(requestedIds).catch((e: unknown) => {
    throw toPostError(e);
  });

  const expanded = new Set<string>();
  const cityIds: string[] = [];
  for (const location of locations) {
    if (location.status !== LocationStatus.ACTIVE) continue;
    expanded.add(location.id);
    if (location.type === LocationType.CITY) cityIds.push(location.id);
    if (location.type === LocationType.DISTRICT && location.parent_id) {
      expanded.add(location.parent_id);
    }
  }

  for (const cityId of cityIds) {
    const districts = await repo
      .findActiveChildren(cityId, LocationType.DISTRICT)
      .catch((e: unknown) => {
        throw toPostError(e);
      });
    for (const district of districts) expanded.add(district.id);
  }

  return [...expanded];
}

async function resolveFeedLocationIds(params: {
  location_id?: string;
  location_ids?: string[];
  district_filter?: boolean;
  city_filter?: boolean;
}): Promise<string[]> {
  const { location_id, location_ids, district_filter, city_filter } = params;

  if (location_ids?.length) {
    return expandFeedLocationIds(location_ids);
  }

  if (!location_id) {
    return [];
  }

  if (district_filter) {
    return [location_id];
  }

  if (city_filter) {
    const districts = await locationRepository()
      .findActiveChildren(location_id, LocationType.DISTRICT)
      .catch((e: unknown) => {
        throw toPostError(e);
      });
    return [location_id, ...districts.map((district) => district.id)];
  }

  return expandFeedLocationIds([location_id]);
}

export async function getFeed(params: FeedParams = {}): Promise<FeedResult> {
  try {
    const {
      location_id,
      location_ids,
      district_filter = false,
      city_filter = false,
      includeStreetReach = false,
      limit = PAGINATION.DEFAULT_LIMIT,
      cursor,
    } = params;
    const normalizedLimit = Number.isFinite(limit)
      ? Math.min(50, Math.max(1, Math.trunc(limit)))
      : PAGINATION.DEFAULT_LIMIT;

    if (!location_id && !location_ids?.length) {
      logger.warn("[posts.queries] Empty feed locations:", { params });
      return { posts: [], hasMore: false };
    }

    const expandedIds = await resolveFeedLocationIds({
      location_id,
      location_ids,
      district_filter,
      city_filter,
    });

    if (expandedIds.length === 0) {
      logger.warn("[posts.queries] No valid locations after expansion:", {
        location_id,
        location_ids,
      });
      return { posts: [], hasMore: false };
    }

    let query = supabase
      .from("posts")
      .select(
        `
          id,
          author_profile_id,
          content,
          type,
          location_id,
          reach,
          images,
          tags,
          likes_count,
          comments_count,
          confirmations_count,
          is_verified,
          is_published,
          created_at,
          updated_at,
          author_profile:profiles!author_profile_id(
            id,
            name,
            display_name,
            avatar_url,
            verified
          ),
          location:locations(
            id,
            name,
            type,
            parent_id
          )
        `,
      )
      .in("location_id", expandedIds)
      .eq("is_published", true)
      .eq("is_hidden", false)
      .eq("is_removed", false)
      .not("content", "ilike", "[MOCK%")
      .not("content", "ilike", "[SEED%")
      .not("content", "ilike", "[DEV%")
      .not("content", "ilike", "[TEST%")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(normalizedLimit + 1);

    if (!includeStreetReach) {
      query = query.or("reach.is.null,reach.neq.street");
    }

    if (cursor) {
      const decodedCursor = decodePostFeedCursor(cursor);
      const keysetFilter = postFeedKeysetFilter(decodedCursor);
      query = keysetFilter
        ? query.or(keysetFilter)
        : query.lt("created_at", decodedCursor.createdAt);
    }

    const { data: posts, error } = await query;

    if (error) {
      logger.error("[posts.queries] Feed query error:", {
        error: error.message,
        params,
      });
      throw new PostError(error.message, error.code || "FETCH_FAILED");
    }

    const rows = (posts ?? []).filter((post) => !hasTechnicalSeedMarker(post.content));
    const hasMore = rows.length > normalizedLimit;
    const pageRows = hasMore ? rows.slice(0, normalizedLimit) : rows;
    // Autor normalizado na fonte (onda 31): sem isto o CommunityFeed caía
    // sempre em "Morador" sem avatar/selo — a query já trazia o
    // author_profile, mas ninguém mapeava p/ author_name/author_avatar/
    // is_verified_resident (busca por autor também morta). Nome público =
    // display_name ?? name (regra SSOT de Profile.ts, nunca só name).
    const resultPosts = pageRows.map((post) => {
      const authorProfile = post.author_profile as
        | {
            name?: string | null;
            display_name?: string | null;
            avatar_url?: string | null;
            verified?: boolean | null;
          }
        | null
        | undefined;
      return {
        ...post,
        author_name:
          authorProfile?.display_name?.trim() ||
          authorProfile?.name?.trim() ||
          "Morador",
        author_avatar: authorProfile?.avatar_url?.trim() || undefined,
        is_verified_resident: authorProfile?.verified === true,
      };
    });
    const nextCursor =
      hasMore && resultPosts.length > 0
        ? encodePostFeedCursor({
            createdAt: resultPosts[resultPosts.length - 1].created_at,
            id: resultPosts[resultPosts.length - 1].id,
          })
        : undefined;

    return {
      posts: resultPosts as Post[],
      nextCursor,
      hasMore,
    };
  } catch (error) {
    if (error instanceof PostError) throw error;
    logger.error("[posts.queries] Unexpected feed error:", error);
    trackError(error as Error, {
      component: "posts.queries",
      action: "getFeed",
      metadata: { limit: params.limit },
    });
    throw new PostError("Unexpected error fetching feed", "UNKNOWN_ERROR");
  }
}

