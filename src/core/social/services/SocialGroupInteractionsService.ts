/**
 * Social group interactions service.
 *
 * SSOT for group membership and group message interactions.
 */

import { supabase } from "@/integrations/supabase";
import type { Database, Json } from "@/integrations/supabase";
import { profileService } from "@/core/profiles/services/ProfileService";
import { COMMUNITY_RUNTIME_LIMITS } from "@/shared/constants/communityRuntime";
import { trackError } from "@/shared/utils/errorTracking";
import { extractErrorMessage } from "@/shared/utils/friendlyError";
import type {
  CreateGroupMessageData,
  GroupMember,
  GroupMessage,
} from "@/core/social/types";
import {
  assertValidGroupMemberRole,
  assertValidGroupMessageContent,
  assertValidGroupMessageType,
  assertValidGroupReportReason,
  assertValidGroupReportStatus,
  assertValidInteractionId,
  sanitizeGroupMessageMedia,
  sanitizeGroupReportDetails,
} from "@/core/social/groupMessageWriteGate";

type QueryResult<T> = Promise<{ data: T; error: { code?: string; message?: string } | null }>;

interface QueryBuilder<TRow> {
  select(columns?: string): QueryBuilder<TRow>;
  insert(values: unknown): QueryBuilder<TRow>;
  update(values: unknown): QueryBuilder<TRow>;
  delete(): QueryBuilder<TRow>;
  eq(column: string, value: unknown): QueryBuilder<TRow>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<TRow>;
  range(from: number, to: number): QueryBuilder<TRow>;
  limit(count: number): QueryBuilder<TRow>;
  single(): QueryResult<TRow>;
  maybeSingle(): QueryResult<TRow | null>;
  then<TResult1 = { data: TRow[]; error: { code?: string; message?: string } | null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: TRow[]; error: { code?: string; message?: string } | null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
}

interface SocialGroupDbClient {
  from<TRow>(table: string): QueryBuilder<TRow>;
}

interface GroupReactionStateRow {
  message_id: string;
  likes_count: number;
  is_liked: boolean;
}

interface GroupReactionRpcClient {
  rpc(
    functionName: "list_group_message_reaction_state",
    params: { p_message_ids: string[] },
  ): Promise<{ data: GroupReactionStateRow[] | null; error: { message?: string } | null }>;
  rpc(
    functionName: "toggle_group_message_like",
    params: { p_message_id: string },
  ): Promise<{ data: GroupReactionStateRow | null; error: { message?: string } | null }>;
}

type GroupMemberRow = Database["public"]["Tables"]["group_members_new"]["Row"];
type GroupMessageRow = Database["public"]["Tables"]["group_messages_new"]["Row"];
type GroupMessageReportRow =
  Database["public"]["Tables"]["group_message_reports"]["Row"];

function boundedInteger(value: number, minimum: number, maximum: number): number {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(Math.max(Math.trunc(value), minimum), maximum);
}

interface GroupMessageWithProfileRow extends GroupMessageRow {
  profile?:
    | { id: string; name: string; avatar_url?: string | null }
    | Array<{ id: string; name: string; avatar_url?: string | null }>
    | null;
}

interface GroupMessageReportListRow {
  id: string;
  message_id: string;
  reason: string;
  details?: string | null;
  status: string;
  moderation_history?: Json;
  created_at: string;
  message?: {
    id: string;
    content: string;
    message_type?: string;
    created_at: string;
    sender_profile_id: string;
    profile?:
      | { id: string; name: string; avatar_url?: string | null }
      | Array<{ id: string; name: string; avatar_url?: string | null }>
      | null;
  } | null;
}

interface ModerationHistoryItem {
  at: string;
  status: string;
  moderator_profile_id?: string;
}

function asModerationHistory(value: Json | undefined): ModerationHistoryItem[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const history: ModerationHistoryItem[] = [];

  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }

    const candidate = item as Record<string, unknown>;
    if (typeof candidate.at !== "string" || typeof candidate.status !== "string") {
      continue;
    }

    history.push({
      at: candidate.at,
      status: candidate.status,
      moderator_profile_id:
        typeof candidate.moderator_profile_id === "string"
          ? candidate.moderator_profile_id
          : undefined,
    });
  }

  return history;
}

export class SocialGroupInteractionsService {
  private static readonly db = supabase as unknown as SocialGroupDbClient;
  private static readonly reactionRpc =
    supabase as unknown as GroupReactionRpcClient;

  /**
   * Entrar em um grupo usando profile ativo
   */
  static async joinGroup(
    groupId: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      assertValidInteractionId(groupId, "Grupo");
      const activeProfile =
        await profileService.getRequiredActiveProfile();

      const { error } = await this.db
        .from<GroupMemberRow>("group_members_new")
        .insert({
          group_id: groupId,
          member_profile_id: activeProfile.id,
        });

      if (error) {
        // Ignorar erro de duplicata (ja e membro)
        if (error.code === "23505") {
          return { success: true };
        }
        throw error;
      }

      return { success: true };
    } catch (error) {
      const err = error as Error;
      trackError(err, {
        component: "SocialGroupInteractionsService",
        action: "joinGroup",
        metadata: { groupId },
      });
      return { success: false, error: err.message };
    }
  }

  /**
   * Sair de um grupo usando profile ativo
   */
  static async leaveGroup(
    groupId: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      assertValidInteractionId(groupId, "Grupo");
      const activeProfile =
        await profileService.getRequiredActiveProfile();

      // Sem .select(), RLS filtrando a linha (ou vínculo já inexistente)
      // devolve error=null e 0 linhas: sucesso falso, a UI afirmaria a
      // saída com a pessoa ainda no grupo. Confirmar a linha removida,
      // mesmo padrão de updateGroupMemberRole/deleteGroupMessage.
      const { data, error } = await this.db
        .from<GroupMemberRow>("group_members_new")
        .delete()
        .eq("group_id", groupId)
        .eq("member_profile_id", activeProfile.id)
        .select("id");

      if (error) throw error;
      if (!data?.length) {
        return {
          success: false,
          error: "Você não é membro deste grupo ou a saída não foi confirmada",
        };
      }

      return { success: true };
    } catch (error) {
      const err = error as Error;
      trackError(err, {
        component: "SocialGroupInteractionsService",
        action: "leaveGroup",
        metadata: { groupId },
      });
      return { success: false, error: err.message };
    }
  }

  static async updateGroupMemberRole(
    groupId: string,
    memberProfileId: string,
    role: "admin" | "moderator" | "member",
  ): Promise<{ success: boolean; error?: string }> {
    try {
      assertValidInteractionId(groupId, "Grupo");
      assertValidInteractionId(memberProfileId, "Membro");
      const judgedRole = assertValidGroupMemberRole(role);
      // Sem .select(), RLS filtrando a linha devolve error=null e 0
      // linhas: sucesso falso. Confirmar a linha afetada (onda 12).
      const { data, error } = await this.db
        .from<GroupMemberRow>("group_members_new")
        .update({ role: judgedRole })
        .eq("group_id", groupId)
        .eq("member_profile_id", memberProfileId)
        .select("id");

      if (error) throw error;
      if (!data?.length) {
        return { success: false, error: "Membro do grupo não encontrado" };
      }
      return { success: true };
    } catch (error) {
      const err = error as Error;
      trackError(err, {
        component: "SocialGroupInteractionsService",
        action: "updateGroupMemberRole",
        metadata: { groupId, memberProfileId, role },
      });
      return { success: false, error: err.message };
    }
  }

  /**
   * Verificar se profile e membro de um grupo
   */
  static async isMemberOfGroup(
    groupId: string,
  ): Promise<boolean> {
    try {
      const activeProfile =
        await profileService.getRequiredActiveProfile();

      const { data, error } = await this.db
        .from<Pick<GroupMemberRow, "id">>("group_members_new")
        .select("id")
        .eq("group_id", groupId)
        .eq("member_profile_id", activeProfile.id)
        .maybeSingle();

      if (error) throw error;

      return !!data;
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "isMemberOfGroup",
        metadata: { groupId },
      });
      // Onda 291B: falha != nao-membro. false so quando a consulta
      // responde sem linha; erro (rede/RLS/perfil) relanca para o
      // consumidor expor erro+retry em vez de afirmar "fora do grupo".
      throw error;
    }
  }

  /**
   * Membership do profile ativo num grupo (linha própria, com papel).
   * Onda 314B: isMember/userRole nunca derivam da página de membros
   * (limit 50, joined_at asc) — quem entrou depois dos 50 primeiros
   * virava "não-membro", perdia o papel e o direito de postar.
   * null só quando a consulta responde sem linha; erro relança
   * (falha != não-membro, mesmo contrato da 291B).
   */
  static async getOwnGroupMembership(
    groupId: string,
  ): Promise<{ role: string } | null> {
    try {
      assertValidInteractionId(groupId, "Grupo");
      const activeProfile =
        await profileService.getRequiredActiveProfile();

      const { data, error } = await this.db
        .from<Pick<GroupMemberRow, "role">>("group_members_new")
        .select("role")
        .eq("group_id", groupId)
        .eq("member_profile_id", activeProfile.id)
        .maybeSingle();

      if (error) throw error;
      return data ? { role: data.role } : null;
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "getOwnGroupMembership",
        metadata: { groupId },
      });
      throw error;
    }
  }

  /**
   * Buscar membros de um grupo
   */
  static async getGroupMembers(
    groupId: string,
    limit = 50,
    offset = 0,
  ): Promise<GroupMember[]> {
    try {
      const boundedLimit = boundedInteger(limit, 1, 100);
      const boundedOffset = boundedInteger(offset, 0, Number.MAX_SAFE_INTEGER);
      const { data, error } = await this.db
        .from<GroupMember>("group_members_new")
        .select(
          `
          *,
          profile:member_profile_id(id, name, avatar_url)
        `,
        )
        .eq("group_id", groupId)
        .order("joined_at", { ascending: true })
        .range(boundedOffset, boundedOffset + boundedLimit - 1);

      if (error) throw error;

      return data || [];
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "getGroupMembers",
        metadata: { groupId, limit },
      });
      // Onda 290B: falha != grupo vazio; relanca (ver GroupService).
      throw error;
    }
  }

  /**
   * Enviar mensagem em um grupo usando profile ativo
   */
  static async sendGroupMessage(
    data: CreateGroupMessageData,
  ): Promise<{ success: boolean; message?: GroupMessage; error?: string }> {
    try {
      // Portão de escrita (onda 22): grupo, conteúdo, tipo e o par de
      // mídia julgados pelos puros de groupMessageWriteGate antes de
      // qualquer ida ao banco — "system" não nasce no cliente, imagem/
      // áudio sem o par exigido pelo trigger não gravam.
      assertValidInteractionId(data.groupId, "Grupo");
      const judgedContent = assertValidGroupMessageContent(data.content);
      const judgedType = assertValidGroupMessageType(data.messageType);
      const judgedMedia = sanitizeGroupMessageMedia(data, judgedType);
      const activeProfile =
        await profileService.getRequiredActiveProfile();

      const payload: Partial<Database["public"]["Tables"]["group_messages_new"]["Insert"]> = {
        group_id: data.groupId,
        sender_profile_id: activeProfile.id,
        content: judgedContent,
      };

      if (judgedType && judgedType !== "text") payload.message_type = judgedType;
      if (judgedMedia.mediaUrl) payload.media_url = judgedMedia.mediaUrl;
      if (judgedMedia.mediaMimeType) payload.media_mime_type = judgedMedia.mediaMimeType;
      if (typeof judgedMedia.audioDurationSeconds === "number") {
        payload.audio_duration_seconds = judgedMedia.audioDurationSeconds;
      }
      if (judgedMedia.metadata) payload.metadata = judgedMedia.metadata as Json;

      const { data: message, error } = await this.db
        .from<GroupMessage>("group_messages_new")
        .insert(payload)
        .select(
          `
          *,
          profile:sender_profile_id(id, name, avatar_url)
        `,
        )
        .single();

      if (error) throw error;

      return { success: true, message };
    } catch (error) {
      const err = error as Error;
      trackError(err, {
        component: "SocialGroupInteractionsService",
        action: "sendGroupMessage",
        metadata: { groupId: data.groupId },
      });
      return { success: false, error: err.message };
    }
  }

  /**
   * Buscar mensagens de um grupo
   */
  static async getGroupMessages(
    groupId: string,
    limit: number = 50,
    offset: number = 0,
  ): Promise<GroupMessage[]> {
    try {
      const boundedLimit = boundedInteger(
        limit,
        1,
        COMMUNITY_RUNTIME_LIMITS.SOCIAL_PAGE_SIZE,
      );
      if (
        Number.isFinite(offset) &&
        offset > COMMUNITY_RUNTIME_LIMITS.SOCIAL_PAGE_OFFSET_MAX
      ) {
        return [];
      }
      const boundedOffset = boundedInteger(
        offset,
        0,
        COMMUNITY_RUNTIME_LIMITS.SOCIAL_PAGE_OFFSET_MAX,
      );
      const { data, error } = await this.db
        .from<GroupMessage>("group_messages_new")
        .select(
          `
          *,
          profile:sender_profile_id(id, name, avatar_url)
        `,
        )
        .eq("group_id", groupId)
        .order("created_at", { ascending: false })
        .range(boundedOffset, boundedOffset + boundedLimit - 1);

      if (error) throw error;
      const messages = data || [];
      const reactionStates = await this.getGroupMessageReactionStates(
        messages.map((message) => message.id),
      );
      return messages.map((message) => ({
        ...message,
        likes_count: reactionStates.get(message.id)?.likes_count ?? 0,
        is_liked: reactionStates.get(message.id)?.is_liked ?? false,
      }));
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "getGroupMessages",
        metadata: { groupId, limit, offset },
      });
      // Onda 310B: falha != conversa vazia. [] afirmava "Nenhuma
      // mensagem ainda" numa falha transitória, sem retry; relança
      // para a query expor o erro (ver GrupoDetailChat).
      throw error;
    }
  }

  static async getGroupMessageReactionStates(
    messageIds: string[],
  ): Promise<Map<string, GroupReactionStateRow>> {
    const uniqueMessageIds = [...new Set(messageIds)].slice(0, 100);
    if (uniqueMessageIds.length === 0) return new Map();

    try {
      const { data, error } = await this.reactionRpc.rpc(
        "list_group_message_reaction_state",
        { p_message_ids: uniqueMessageIds },
      );
      if (error) throw error;
      return new Map((data ?? []).map((state) => [state.message_id, state]));
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "getGroupMessageReactionStates",
        metadata: { messageCount: uniqueMessageIds.length },
      });
      // Onda 310B: mapa vazio inventava likes_count=0/is_liked=false
      // para toda mensagem; relança junto com getGroupMessages.
      throw error;
    }
  }

  static async toggleGroupMessageLike(
    messageId: string,
  ): Promise<{ success: boolean; state?: GroupReactionStateRow; error?: string }> {
    try {
      const { data, error } = await this.reactionRpc.rpc(
        "toggle_group_message_like",
        { p_message_id: messageId },
      );
      if (error) throw error;
      if (!data) throw new Error("Estado da reacao nao retornado");
      return { success: true, state: data };
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "toggleGroupMessageLike",
        metadata: { messageId },
      });
      return { success: false, error: extractErrorMessage(error) };
    }
  }

  /**
   * Deletar mensagem de grupo (apenas o autor pode deletar)
   */
  static async deleteGroupMessage(
    messageId: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      assertValidInteractionId(messageId, "Mensagem");
      // Confirmar a linha afetada (onda 12): sem .select(), 0 linhas
      // com error=null fingia mensagem apagada.
      const { data, error } = await this.db
        .from<GroupMessageRow>("group_messages_new")
        .delete()
        .eq("id", messageId)
        .select("id");

      if (error) throw error;

      if (!data?.length) {
        return { success: false, error: "Mensagem de grupo não encontrada" };
      }

      return { success: true };
    } catch (error) {
      const err = error as Error;
      trackError(err, {
        component: "SocialGroupInteractionsService",
        action: "deleteGroupMessage",
        metadata: { messageId },
      });
      return { success: false, error: err.message };
    }
  }

  static async updateGroupMessage(
    messageId: string,
    content: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      assertValidInteractionId(messageId, "Mensagem");
      const judgedContent = assertValidGroupMessageContent(content);

      const { data, error } = await this.db
        .from<GroupMessageRow>("group_messages_new")
        .update({ content: judgedContent })
        .eq("id", messageId)
        .select("id");
      if (error) throw error;
      if (!data?.length) {
        return { success: false, error: "Mensagem de grupo não encontrada" };
      }
      return { success: true };
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "updateGroupMessage",
        metadata: { messageId },
      });
      return { success: false, error: extractErrorMessage(error) };
    }
  }

  static async reportGroupMessage(
    messageId: string,
    reason: string,
    details?: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      assertValidInteractionId(messageId, "Mensagem");
      const judgedReason = assertValidGroupReportReason(reason);
      const judgedDetails = sanitizeGroupReportDetails(details);
      const activeProfile =
        await profileService.getRequiredActiveProfile();
      const { data: messageRow, error: messageError } = await this.db
        .from<Pick<GroupMessageRow, "id" | "group_id">>(
          "group_messages_new",
        )
        .select("id, group_id")
        .eq("id", messageId)
        .maybeSingle();

      if (messageError) throw messageError;
      if (!messageRow) return { success: false, error: "Mensagem nao encontrada" };

      const payload = {
        group_id: messageRow.group_id,
        message_id: messageId,
        reporter_profile_id: activeProfile.id,
        reason: judgedReason,
        details: judgedDetails,
      };

      const { error } = await this.db
        .from<GroupMessageReportRow>("group_message_reports")
        .insert(payload);
      if (error) {
        if (error.code === "23505") {
          return { success: false, error: "Voce ja denunciou esta mensagem" };
        }
        throw error;
      }
      return { success: true };
    } catch (error) {
      const err = error as Error;
      trackError(err, {
        component: "SocialGroupInteractionsService",
        action: "reportGroupMessage",
        metadata: { messageId },
      });
      return { success: false, error: err.message };
    }
  }

  static async getGroupMessageReports(
    groupId: string,
  ): Promise<{
    items: Array<{
      id: string;
      message_id: string;
      reason: string;
      details?: string | null;
      status: string;
      created_at: string;
      moderation_history?: Array<{
        at: string;
        status: string;
        moderator_profile_id?: string;
      }>;
      message?: {
        id: string;
        content: string;
        message_type?: string;
        created_at: string;
        sender_profile_id: string;
        profile?: { id: string; name: string; avatar_url?: string | null };
      } | null;
    }>;
    hasMore: boolean;
  }> {
    try {
      const { data, error } = await this.db
        .from<GroupMessageReportListRow>("group_message_reports")
        .select(`
          id,
          message_id,
          reason,
          details,
          status,
          moderation_history,
          created_at,
          message:group_messages_new!group_message_reports_message_id_fkey(
            id,
            content,
            message_type,
            created_at,
            sender_profile_id,
            profile:profiles!group_messages_new_sender_profile_id_fkey(id,name,avatar_url)
          )
        `)
        .eq("group_id", groupId)
        .order("created_at", { ascending: false })
        // 51ª linha é só a prova de truncamento (onda 337B): sem ela o
        // painel afirmava as 50 mais recentes como total da fila.
        .limit(51);
      if (error) throw error;
      const rows = data || [];
      return {
        hasMore: rows.length > 50,
        items: rows.slice(0, 50).map((report) => ({
        ...report,
        moderation_history: asModerationHistory(report.moderation_history),
        message: report.message
          ? {
              ...report.message,
              profile: Array.isArray(report.message.profile)
                ? report.message.profile[0] || null
                : report.message.profile,
            }
          : null,
        })),
      };
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "getGroupMessageReports",
        metadata: { groupId },
      });
      // Erro ≠ fila vazia: propagar para o react-query (isError) em vez de
      // afirmar "sem denúncias" com a leitura quebrada.
      throw error;
    }
  }

  static async updateGroupMessageReportStatus(
    reportId: string,
    status: "reviewing" | "resolved" | "dismissed",
  ): Promise<{ success: boolean; error?: string }> {
    try {
      assertValidInteractionId(reportId, "Denuncia");
      const judgedStatus = assertValidGroupReportStatus(status);
      const { data, error } = await this.db
        .from<GroupMessageReportRow>("group_message_reports")
        .update({ status: judgedStatus })
        .eq("id", reportId)
        .select("id");
      if (error) throw error;
      if (!data?.length) {
        return { success: false, error: "Denúncia de mensagem não encontrada" };
      }
      return { success: true };
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "updateGroupMessageReportStatus",
        metadata: { reportId, status },
      });
      return { success: false, error: extractErrorMessage(error) };
    }
  }

  /**
   * Busca mensagem de grupo por ID
   */
  static async getGroupMessageById(messageId: string): Promise<Record<string, unknown> | null> {
    try {
      const { data, error } = await this.db
        .from<GroupMessageWithProfileRow>("group_messages_new")
        .select("*, profile:sender_profile_id(id, name, avatar_url)")
        .eq("id", messageId)
        .maybeSingle();

      if (error) throw error;
      // null = nao encontrada/invisivel (resposta valida), nao falha.
      if (!data) return null;

      return {
        ...data,
        profile:
          Array.isArray(data.profile) && data.profile.length > 0
            ? data.profile[0]
            : data.profile,
      };
    } catch (error) {
      trackError(error as Error, {
        component: "SocialGroupInteractionsService",
        action: "getGroupMessageById",
        metadata: { messageId },
      });
      // Onda 291B: falha != mensagem inexistente; relanca (ver
      // isMemberOfGroup) para o realtime reconciliar via refetch.
      throw error;
    }
  }
}
