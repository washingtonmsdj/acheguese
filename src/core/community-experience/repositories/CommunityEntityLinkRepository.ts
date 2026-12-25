import { supabase } from "@/integrations/supabase";
import {
  COMMUNITY_ENTITY_LINK_REQUEST_DEFAULTS,
  type CommunityEntityLinkListOptions,
  type CommunityEntityLinkRecord,
  type CommunityEntityLinkRequestInput,
  type CommunityEntityType,
} from "@/core/community-experience/types";

const COMMUNITY_ENTITY_LINK_SELECT = [
  "id",
  "community_id",
  "entity_type",
  "entity_id",
  "link_type",
  "status",
  "created_by_profile_id",
  "approved_by_profile_id",
  "approved_at",
  "starts_at",
  "ends_at",
  "priority",
  "metadata",
  "created_at",
  "updated_at",
].join(",");

function isDuplicateCommunityEntityLinkError(error: {
  code?: string;
  message?: string;
}): boolean {
  const message = error.message?.toLowerCase() ?? "";
  return error.code === "23505" || message.includes("duplicate key");
}

export class CommunityEntityLinkRepository {
  private static async findExistingLink(
    communityId: string,
    entityType: CommunityEntityType,
    entityId: string,
  ): Promise<CommunityEntityLinkRecord | null> {
    const { data, error } = await supabase
      .from("community_entity_links" as never)
      .select(COMMUNITY_ENTITY_LINK_SELECT)
      .eq("community_id", communityId)
      .eq("entity_type", entityType)
      .eq("entity_id", entityId)
      .eq("link_type", "member_submitted")
      .maybeSingle();

    // Erro != ausente (onda 290B): null aqui afirmava "vinculo nao
    // existe" em falha real de leitura, e o caminho do duplicado
    // devolvia esse null como se o pedido tivesse sido recusado.
    if (error) throw error;
    if (!data) return null;
    return data as CommunityEntityLinkRecord;
  }

  static async listActiveByCommunity(
    communityId: string,
    options: CommunityEntityLinkListOptions = {},
  ): Promise<CommunityEntityLinkRecord[]> {
    const now = new Date().toISOString();
    const boundedLimit = Math.min(Math.max(options.limit ?? 100, 1), 100);
    let query = supabase
      .from("community_entity_links" as never)
      .select(COMMUNITY_ENTITY_LINK_SELECT)
      .eq("community_id", communityId)
      .eq("status", "active")
      .or(`starts_at.is.null,starts_at.lte.${now}`)
      .or(`ends_at.is.null,ends_at.gt.${now}`)
      .order("priority", { ascending: false })
      .order("created_at", { ascending: false });

    if (options.entityTypes?.length) {
      query = query.in("entity_type", [...options.entityTypes]);
    }

    query = query.limit(boundedLimit);

    const { data, error } = await query;
    // Erro != vazio (onda 287B): falha nao vira "sem vinculos", que o
    // overview traduzia em fallback territorial silencioso. Quem pode
    // degradar (busca) ja captura explicitamente.
    if (error) throw error;
    return (data ?? []) as CommunityEntityLinkRecord[];
  }

  static async listActiveByEntity(
    entityType: CommunityEntityType,
    entityId: string,
  ): Promise<CommunityEntityLinkRecord[]> {
    const { data, error } = await supabase
      .from("community_entity_links" as never)
      .select(COMMUNITY_ENTITY_LINK_SELECT)
      .eq("entity_type", entityType)
      .eq("entity_id", entityId)
      .eq("status", "active")
      .order("priority", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100);

    // Erro != vazio (onda 287B): falha nao vira "sem vinculos", que o
    // overview traduzia em fallback territorial silencioso. Quem pode
    // degradar (busca) ja captura explicitamente.
    if (error) throw error;
    return (data ?? []) as CommunityEntityLinkRecord[];
  }

  // Nunca resolve null: ou devolve o registro (criado ou o duplicado
  // ja existente) ou rejeita. O null de recusa vive so no service.
  static async requestCommunityLink(
    input: CommunityEntityLinkRequestInput,
  ): Promise<CommunityEntityLinkRecord> {
    const payload = {
      community_id: input.communityId,
      entity_type: input.entityType,
      entity_id: input.entityId,
      link_type: COMMUNITY_ENTITY_LINK_REQUEST_DEFAULTS.LINK_TYPE,
      status: COMMUNITY_ENTITY_LINK_REQUEST_DEFAULTS.STATE,
      created_by_profile_id: input.createdByProfileId,
      priority: COMMUNITY_ENTITY_LINK_REQUEST_DEFAULTS.PRIORITY,
      metadata: input.metadata ?? {},
    };

    const { data, error } = await supabase
      .from("community_entity_links" as never)
      .insert(payload as never)
      .select(COMMUNITY_ENTITY_LINK_SELECT)
      .maybeSingle();

    if (error) {
      if (isDuplicateCommunityEntityLinkError(error)) {
        const existing = await this.findExistingLink(
          input.communityId,
          input.entityType,
          input.entityId,
        );
        if (!existing) {
          // Duplicado sem linha legivel e inconsistencia, nao recusa:
          // null aqui era indistinguivel de inelegivel.
          throw new Error(
            "Vinculo duplicado sem registro existente legivel.",
          );
        }
        return existing;
      }

      // Erro != inelegivel (onda 290B): null e a postura legitima de
      // recusa do CommunityEntityLinkService (dado sujo/inelegivel);
      // falha do insert precisa rejeitar para quem chama distinguir.
      throw error;
    }

    if (!data) {
      throw new Error("Insert do vinculo sem registro devolvido.");
    }
    return data as CommunityEntityLinkRecord;
  }
}
