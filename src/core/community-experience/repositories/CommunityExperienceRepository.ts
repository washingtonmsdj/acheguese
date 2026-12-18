import { supabase } from "@/integrations/supabase";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";
import type {
  CommunitySearchResult,
  CommunityTerritoryType,
  TerritorialCommunityProfile,
  TerritoryCommunityRecord,
} from "@/core/community-experience/types";

const COMMUNITY_SELECT = [
  "id",
  "name",
  "slug",
  "city_id",
  "territory_type",
  "territory_id",
  "status",
].join(",");

const COMMUNITY_SEARCH_SELECT = [
  "id",
  "name",
  "slug",
  "city_id",
  "territory_type",
  "territory_id",
  "status",
  "headline",
  "description",
  "is_featured",
  "sort_order",
].join(",");

type CommunitySearchRow = CommunitySearchResult;

function mapCommunitySearchRow(row: CommunitySearchRow): CommunitySearchResult {
  return row;
}

export class CommunityExperienceRepository {
  static async findCommunityById(id: string): Promise<TerritoryCommunityRecord | null> {
    const { data, error } = await supabase
      .from("territory_communities" as never)
      .select(COMMUNITY_SELECT)
      .eq("id", id)
      .maybeSingle();

    // Erro != nao-encontrado (onda 288B): null aqui afirmava "comunidade
    // inexistente" em falha real. Quem chama decide a degradacao.
    if (error) throw error;
    if (!data) return null;
    return data as TerritoryCommunityRecord;
  }

  static async findCommunityByCityAndSlug(
    cityId: string,
    slug: string,
  ): Promise<TerritoryCommunityRecord | null> {
    const { data, error } = await supabase
      .from("territory_communities" as never)
      .select(COMMUNITY_SELECT)
      .eq("city_id", cityId)
      .eq("slug", slug)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    return data as TerritoryCommunityRecord;
  }

  static async findCommunityProfileByTerritory(
    territoryType: CommunityTerritoryType,
    territoryId: string,
  ): Promise<TerritorialCommunityProfile | null> {
    const { data, error } = await supabase
      .from("territory_communities" as never)
      .select("*")
      .eq("territory_type", territoryType)
      .eq("territory_id", territoryId)
      .maybeSingle();

    // Erro != sem perfil persistido (onda 288B): null aqui fazia
    // getCommunityProfile devolver o perfil fallback como se fosse
    // verdade e o useCommunityAccess nunca via isError (fail-open).
    if (error) throw error;
    if (!data) return null;
    return data as TerritorialCommunityProfile;
  }

  static async searchPublicCommunities(
    query: string,
    limit = 12,
  ): Promise<CommunitySearchResult[]> {
    const searchFilter = buildSafeOrILikeFilter(
      ["name", "slug", "headline", "description"],
      query,
    );
    if (!searchFilter) return [];

    const { data, error } = await supabase
      .from("territory_communities" as never)
      .select(COMMUNITY_SEARCH_SELECT)
      .neq("status", "inactive")
      .or(searchFilter)
      .order("is_featured", { ascending: false })
      .order("sort_order", { ascending: true })
      .limit(limit);

    // Erro != vazio (onda 287B): [] aqui fazia o bucket communities da
    // busca federada afirmar "nenhum resultado" em falha real, sem o
    // failedBuckets (283B) sinalizar. Quem chama decide a degradacao.
    if (error) throw error;
    return ((data ?? []) as unknown as CommunitySearchRow[]).map(
      mapCommunitySearchRow,
    );
  }

  static async listPublicCommunitiesForDiscovery(
    options: { cityId?: string | null; limit?: number } = {},
  ): Promise<CommunitySearchResult[]> {
    let query = supabase
      .from("territory_communities" as never)
      .select(COMMUNITY_SEARCH_SELECT)
      .neq("status", "inactive")
      .order("is_featured", { ascending: false })
      .order("sort_order", { ascending: true })
      .limit(options.limit ?? 12);

    if (options.cityId) {
      query = query.eq("city_id", options.cityId);
    }

    const { data, error } = await query;
    // Erro != vazio (onda 288B, irmao do searchPublicCommunities da
    // 287B): [] aqui afirmava "nenhuma comunidade" em falha real.
    // Sem consumidor de UI hoje; quem chamar decide a degradacao
    // (failedBuckets/erro+retry), nunca vazio falso.
    if (error) throw error;
    return ((data ?? []) as unknown as CommunitySearchRow[]).map(
      mapCommunitySearchRow,
    );
  }
}
