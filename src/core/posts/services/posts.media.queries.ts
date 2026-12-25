/**
 * Post media and metrics queries.
 */

import {
  resolveCityToLocationIds,
  resolveNeighborhoodInCity,
} from "@/core/location/helpers/territorialResolver";
import { supabase } from "@/integrations/supabase";
import { trackError } from "@/shared/utils/errorTracking";
import { mapPostsWithImagesRows } from "./post.service.rules";
import { PostError } from "../types";

interface PostWithImageRow {
  id: string;
  images: unknown;
  content?: string | null;
  created_at: string;
  author_profile?: {
    display_name?: string | null;
    avatar_url?: string | null;
  } | null;
}

/** Erro propaga (fail-closed): 0 afirmado em falha fabricava queda
 * de atividade no AdminStatsService.getTableStatsWithTrends, cujo
 * catch ja devolve trends {} honesto. Zero so quando contado. */
export async function getPostsCreatedInPeriod(
  startDate: Date,
  endDate: Date,
): Promise<number> {
  try {
    const { count, error } = await supabase
      .from("posts")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startDate.toISOString())
      .lte("created_at", endDate.toISOString());

    if (error) {
      trackError(error, {
        component: "posts.queries",
        action: "getPostsCreatedInPeriod",
        metadata: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
      });
      throw new PostError(error.message, error.code || "COUNT_FAILED");
    }

    if (count === null) {
      throw new PostError(
        "getPostsCreatedInPeriod: contagem ausente sem erro",
        "COUNT_ERROR",
      );
    }
    return count;
  } catch (error) {
    // Erro != zero posts no periodo (onda 288B), mesmo criterio da
    // irma getPostsCreatedAtInPeriod. Consumidor admin degrada para
    // trends desconhecidas ({}) em vez de tendencia calculada de 0.
    if (error instanceof PostError) throw error;

    trackError(error as Error, {
      component: "posts.queries",
      action: "getPostsCreatedInPeriod",
    });
    throw new PostError("Erro ao contar posts do periodo", "COUNT_ERROR");
  }
}

/**
 * Timestamps de posts publicados criados em um período.
 * Fonte do gráfico de atividade do dashboard admin (onda 6b): a
 * variante de contagem acima não basta pra distribuir por dia, e o
 * getRecentPosts(10) subcontava o período em silêncio. Devolve os
 * created_at da janela [startDate, endDate), pagina até esgotar —
 * sem teto silencioso. Mantém o filtro de publicados do
 * getRecentPosts (a população que a série sempre exibiu). Erro
 * propaga: zerar a série em silêncio é o defeito que a onda corrige.
 */
export async function getPostsCreatedAtInPeriod(
  startDate: Date,
  endDate: Date,
): Promise<string[]> {
  const pageSize = 1000;
  const createdAt: string[] = [];

  try {
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from("posts")
        .select("created_at")
        .eq("is_published", true)
        .gte("created_at", startDate.toISOString())
        .lt("created_at", endDate.toISOString())
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        throw error;
      }

      const page = (data as Array<{ created_at: string }> | null) ?? [];
      page.forEach((row) => createdAt.push(row.created_at));
      if (page.length < pageSize) break;
    }

    return createdAt;
  } catch (error) {
    trackError(error as Error, {
      component: "posts.queries",
      action: "getPostsCreatedAtInPeriod",
      metadata: {
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      },
    });
    throw error;
  }
}

/** Erro propaga (fail-closed): [] em falha afirmava "sem fotos da
 * comunidade". [] legitimo so em sem-match deterministico de
 * localizacao (cidade/bairro nao resolvidos) ou consulta vazia. */
export async function getPostsWithImages(options: {
  locationId?: string | null;
  locationIds?: string[];
  city?: string;
  neighborhood?: string;
  state?: string;
  limit?: number;
}): Promise<
  Array<{
    id: string;
    image_url: string;
    content: string;
    author_name: string;
    author_avatar: string | null;
    created_at: string;
  }>
> {
  try {
    let query = supabase
      .from("posts")
      .select(
        `
          id,
          images,
          content,
          created_at,
          author_profile:profiles!author_profile_id(display_name, avatar_url)
        `,
      )
      .eq("is_published", true)
      .not("images", "eq", "[]")
      .order("created_at", { ascending: false })
      .limit(options.limit ?? 12);

    if (options.locationId) {
      query = query.eq("location_id", options.locationId);
    } else if (options.locationIds?.length) {
      query = query.in("location_id", options.locationIds);
    } else if (options.city && options.state) {
      const cityResolution = await resolveCityToLocationIds(
        options.state,
        options.city,
      );
      if (cityResolution?.districtIds?.length) {
        if (options.neighborhood) {
          const neighborhoodId = await resolveNeighborhoodInCity(
            options.state,
            options.city,
            options.neighborhood,
          );
          if (neighborhoodId) {
            query = query.eq("location_id", neighborhoodId);
          } else {
            return [];
          }
        } else {
          query = query.in("location_id", cityResolution.districtIds);
        }
      } else {
        return [];
      }
    } else if (options.city || options.neighborhood) {
      return [];
    }

    const { data, error } = await query;
    // Erro != nenhuma foto (onda 288B); data ausente sem erro tambem nao
    // e lista vazia provada (onda 315B).
    if (error) {
      throw new PostError(error.message, error.code || "FETCH_FAILED");
    }
    if (!data) {
      throw new PostError(
        "getPostsWithImages: dados ausentes sem erro",
        "FETCH_ERROR",
      );
    }

    return mapPostsWithImagesRows((data as PostWithImageRow[] | null) ?? []);
  } catch (error) {
    if (error instanceof PostError) throw error;

    trackError(error as Error, {
      component: "posts.queries",
      action: "getPostsWithImages",
    });
    throw new PostError("Erro ao buscar posts com imagens", "FETCH_ERROR");
  }
}
