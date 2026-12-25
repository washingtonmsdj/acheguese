import { supabase } from "@/integrations/supabase";
import type { Json } from "@/integrations/supabase";
import { trackError } from "@/shared/utils/errorTracking";
import type { TerritoryFilter } from "@/core/location";
import {
  accentInsensitiveILikeTerm,
  sanitizeForILike,
} from "@/shared/utils/sqlSanitization";
import { profileService } from "@/core/profiles/services/ProfileService";
import { sanitizePostCount } from "@/shared/utils/postCounts";
import {
  assertValidGroupLocationId,
  assertValidGroupName,
  sanitizeGroupCategory,
  sanitizeGroupDescription,
  sanitizeGroupJoinPolicy,
  sanitizeGroupMediaPolicy,
  sanitizeGroupMemberVisibility,
  sanitizeGroupPostingPolicy,
  sanitizeGroupRules,
} from "../groupCreateWriteGate";

interface GroupProfileInfo {
  name: string | null;
  avatar_url: string | null;
}

export interface GroupRow {
  id: string;
  name: string;
  description: string | null;
  category: string;
  members_count: number | null;
  created_at: string;
  created_by: string | null;
  avatar_url?: string | null;
  is_private?: boolean;
  location_id?: string | null;
  profile?: GroupProfileInfo[] | GroupProfileInfo | null;
}

export type GroupCreateInput = {
  name: string;
  description: string;
  category?: string;
  is_private?: boolean;
  location_id: string;
  rules?: string[];
  join_policy?: string;
  posting_policy?: string;
  member_visibility?: string;
  media_policy?: string;
};

interface QueryResult<T> {
  data: T | null;
  error: { message: string; code?: string } | null;
  count?: number | null;
}

/** Erro do PostgREST/RPC vira Error com a mensagem original (causa preservada). */
function asError(error: unknown): Error {
  if (error instanceof Error) return error;
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : "Falha ao consultar grupos da comunidade";
  return Object.assign(new Error(message), { cause: error });
}

type GroupSelectRow = GroupRow;

interface GroupsQueryBuilder {
  select: (
    columns: string,
    options?: { count?: "exact"; head?: boolean },
  ) => GroupsQueryBuilder;
  eq: (column: string, value: string) => GroupsQueryBuilder;
  insert: (
    payload: Record<string, unknown>,
  ) => {
    select: (_columns?: string) => {
      single: () => Promise<QueryResult<GroupSelectRow>>;
    };
  };
  single: () => Promise<QueryResult<GroupSelectRow>>;
  then: PromiseLike<QueryResult<GroupSelectRow[]>>["then"];
}

interface GroupsDbClient {
  from: (table: "groups") => GroupsQueryBuilder;
}

const db = supabase as unknown as GroupsDbClient;

function boundedInteger(value: number, minimum: number, maximum: number): number {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(Math.max(Math.trunc(value), minimum), maximum);
}

function normalizeGroup(group: GroupRow): GroupRow {
  return {
    ...group,
    members_count: sanitizePostCount(group.members_count),
  };
}

interface GroupsPageRpcResponse {
  items?: GroupRow[];
  total_count?: number;
  has_more?: boolean;
  next_offset?: number | null;
}

export class CommunityGroupsService {
  static async getGroupsPage(params: {
    search?: string;
    territoryFilter?: TerritoryFilter;
    offset?: number;
    limit?: number;
    groupIds?: string[];
    onlyMemberGroups?: boolean;
    sortBy?: "recentes" | "populares" | "relevancia";
  }): Promise<{
    items: GroupRow[];
    totalCount: number;
    hasMore: boolean;
    nextOffset: number | null;
  }> {
    const {
      search,
      territoryFilter,
      offset = 0,
      limit = 20,
      groupIds,
      onlyMemberGroups = false,
      sortBy = "recentes",
    } = params;

    try {
      const boundedOffset = boundedInteger(offset, 0, 10_000);
      const boundedLimit = boundedInteger(limit, 1, 100);
      // Busca informada mas impesquisavel ("%%%") nao pode virar null:
      // a RPC trata null como sem filtro e listaria todos os grupos
      // como se tivessem casado. Falha fechado sem consultar.
      // Termo valido vai na variante insensivel a acento do SSOT
      // (a RPC faz ILIKE %termo% no nome; "_" casa com/sem acento),
      // igual aos outros buckets de busca.
      const sanitizedSearch = sanitizeForILike(search ?? "");
      if (search?.trim() && !sanitizedSearch) {
        return { items: [], totalCount: 0, hasMore: false, nextOffset: null };
      }
      const searchTerm = sanitizedSearch
        ? accentInsensitiveILikeTerm(sanitizedSearch)
        : null;
      // Tetos da RPC (list_community_groups_page levanta
      // community_group_filter_too_large): cortar o filtro em silencio
      // devolveria grupos de outro recorte como se fosse o pedido.
      const uniqueGroupIds = groupIds
        ? [...new Set(groupIds.filter((groupId) => groupId.trim().length > 0))]
        : null;
      if (uniqueGroupIds && uniqueGroupIds.length > 500) {
        throw new Error(
          `Filtro de grupos acima do teto suportado (500): ${uniqueGroupIds.length}`,
        );
      }
      const locationIds =
        territoryFilter?.scope === "location"
          ? [territoryFilter.location_id]
          : territoryFilter?.scope === "group"
            ? territoryFilter.location_ids
            : null;
      if (locationIds && locationIds.length > 100) {
        throw new Error(
          `Filtro territorial acima do teto suportado (100): ${locationIds.length}`,
        );
      }

      if (territoryFilter?.scope === "none") {
        return { items: [], totalCount: 0, hasMore: false, nextOffset: null };
      }

      const { data, error } = await supabase.rpc("list_community_groups_page", {
        p_group_ids: uniqueGroupIds,
        p_limit: boundedLimit,
        p_location_ids: locationIds,
        p_offset: boundedOffset,
        p_only_member_groups: onlyMemberGroups,
        p_search: searchTerm,
        p_sort: sortBy,
      });

      if (error) throw asError(error);

      // Contrato da RPC: { items, total_count, has_more, next_offset }.
      // Resposta fora do contrato e falha, nao pagina vazia; has_more
      // sem next_offset avancando e truncamento, nao fim da lista.
      const response = data as unknown as GroupsPageRpcResponse | null;
      if (
        !response ||
        typeof response !== "object" ||
        !Array.isArray(response.items) ||
        typeof response.total_count !== "number" ||
        !Number.isFinite(response.total_count) ||
        response.total_count < 0 ||
        typeof response.has_more !== "boolean"
      ) {
        throw new Error("Resposta inválida ao listar grupos da comunidade");
      }
      const totalCount = sanitizePostCount(response.total_count);
      const hasMore = response.has_more;
      const nextOffset = hasMore ? response.next_offset : null;
      if (
        hasMore &&
        (typeof nextOffset !== "number" ||
          !Number.isFinite(nextOffset) ||
          nextOffset <= boundedOffset)
      ) {
        throw new Error("Resposta inválida ao listar grupos da comunidade");
      }

      return {
        items: response.items.map(normalizeGroup),
        totalCount,
        hasMore,
        nextOffset: nextOffset ?? null,
      };
    } catch (error) {
      // Erro != vazio: quem chama (react-query) precisa ver a falha
      // para mostrar erro/retry, nao "nenhum grupo".
      trackError(error as Error, {
        component: "CommunityGroupsService",
        action: "getGroupsPage",
      });
      throw asError(error);
    }
  }

  static async getGroups(
    search?: string,
    territoryFilter?: TerritoryFilter,
  ): Promise<GroupRow[]> {
    const result = await this.getGroupsPage({
      search,
      territoryFilter,
      limit: 50,
    });
    return result.items;
  }

  static async getGroupById(groupId: string): Promise<GroupRow | null> {
    try {
      const { data, error } = await db
        .from("groups")
        .select("*, profiles:created_by(name, avatar_url)")
        .eq("id", groupId)
        .single();

      // null e so "grupo nao existe" (PGRST116: single() sem linha);
      // erro de leitura/RLS propaga em vez de fingir inexistencia.
      if (error) {
        if (error.code === "PGRST116") return null;
        throw asError(error);
      }
      if (!data) {
        throw new Error("Resposta inválida ao buscar grupo da comunidade");
      }
      return normalizeGroup(data);
    } catch (error) {
      trackError(error as Error, {
        component: "CommunityGroupsService",
        action: "getGroupById",
      });
      throw asError(error);
    }
  }

  static async createGroup(groupData: GroupCreateInput): Promise<GroupRow> {
    try {
      // Onda 23: portão de escrita — tudo é julgado pelo
      // groupCreateWriteGate antes de qualquer ida ao banco; dado
      // sujo rejeita com a mensagem específica sem chamar o insert.
      // Onda 324B: nenhuma recusa (validação, perfil, servidor) vira
      // `null` — o motivo propaga e sucesso só com a linha criada.
      const name = assertValidGroupName(groupData.name);
      const description = sanitizeGroupDescription(groupData.description);
      const category = sanitizeGroupCategory(groupData.category);
      const locationId = assertValidGroupLocationId(groupData.location_id);
      const isPrivate = Boolean(groupData.is_private);
      const activeProfile = await profileService.getRequiredActiveProfile();
      const groupType =
        category === "vizinhanca"
          ? "neighborhood"
          : category
            ? "interest"
            : "community";

      const payload = {
        name,
        description,
        category: category || "geral",
        is_private: isPrivate,
        visibility: isPrivate ? "private" : "public",
        join_policy: sanitizeGroupJoinPolicy(groupData.join_policy, isPrivate),
        posting_policy: sanitizeGroupPostingPolicy(groupData.posting_policy),
        member_visibility: sanitizeGroupMemberVisibility(
          groupData.member_visibility,
        ),
        media_policy: sanitizeGroupMediaPolicy(groupData.media_policy),
        rules: sanitizeGroupRules(groupData.rules),
        capabilities: {
          text: true,
          images: true,
          audio: true,
          polls: true,
          chat: true,
          reactions: true,
          reports: true,
          share_link: true,
        } satisfies Json,
        type: groupType,
        location_id: locationId,
        created_by: activeProfile.id,
      };

      const { data, error } = await db
        .from("groups")
        .insert(payload)
        .select()
        .single();

      if (error) throw error;
      if (!data) {
        throw new Error("Criação do grupo não confirmada pelo servidor.");
      }
      return normalizeGroup(data);
    } catch (error) {
      trackError(error as Error, {
        component: "CommunityGroupsService",
        action: "createGroup",
      });
      throw error;
    }
  }
}
