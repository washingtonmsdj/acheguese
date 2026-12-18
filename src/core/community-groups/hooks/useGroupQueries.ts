import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { QUERY_KEYS } from "@/shared/utils/queryClient";
import { toast } from "sonner";
import { useSessionContext } from "@/core/session"; // ✅ SSOT - Migrado de useAuth
import { SocialGroupInteractionsService } from "@/core/social/services/SocialGroupInteractionsService";
import { GroupService } from "@/core/social/services/GroupService";
import { realtimeService } from "@/core/realtime";
import {
  nextLikeCount,
  sanitizePostCount,
} from "@/shared/utils/postCounts";
import { friendlyGroupJoinError } from "@/shared/utils/groupJoinPolicy";
// Hooks are defined below and exported directly

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

// Onda 344B: mensagens (com is_liked do perfil ativo) e denúncias do
// grupo são dados do viewer, não do grupo sozinho. Sem conta+perfil na
// chave, trocar de conta/perfil na mesma sessão servia o cache do viewer
// anterior (chat privado e fila de moderação alheios) enquanto a nova
// leitura carregava — ou para sempre, se ela falhasse. "anon:sem-perfil"
// preserva a leitura pública sem sessão, em chave própria. As
// invalidações por prefixo (enviar/editar/excluir/atualizar denúncia)
// continuam alcançando as chaves escopadas.
function useGroupViewerKey(): string {
  const { user, activeProfile } = useSessionContext();
  const userId = user?.id?.trim() ? user.id.trim() : "anon";
  const profileId = activeProfile?.id?.trim()
    ? activeProfile.id.trim()
    : "sem-perfil";
  return `${userId}:${profileId}`;
}

function groupMessagesKey(groupId: string, viewerKey: string) {
  return [...QUERY_KEYS.community.groupMessages(groupId), viewerKey] as const;
}

// Types
interface GroupMessage {
  id: string;
  group_id: string;
  sender_profile_id: string; // ✅ GATE 3 FASE 3C - Atualizado para novo modelo
  content: string;
  message_type?: "text" | "image" | "audio" | "poll" | "system";
  media_url?: string | null;
  media_mime_type?: string | null;
  audio_duration_seconds?: number | null;
  created_at: string;
  profile?: {
    id: string;
    name: string;
    avatar_url: string | null;
  };
  likes_count?: number;
  is_liked?: boolean;
}

export const GROUP_MESSAGES_PAGE_SIZE = 100;

function sortGroupMessages(messages: GroupMessage[]): GroupMessage[] {
  return [...messages].sort((left, right) =>
    left.created_at.localeCompare(right.created_at),
  );
}

/**
 * A página recente (desc, do servidor) é a autoridade sobre o trecho que
 * cobre; mensagens em cache mais antigas que ela (histórico já carregado via
 * "carregar anteriores") sobrevivem ao refetch, sem ressuscitar excluídas
 * dentro do trecho coberto. Página parcial = grupo inteiro, cache substituído.
 */
function mergeRecentGroupMessagesPage(
  recentDesc: GroupMessage[],
  cached: GroupMessage[] | undefined,
): GroupMessage[] {
  const recent = sortGroupMessages(recentDesc);
  if (!cached?.length || recentDesc.length < GROUP_MESSAGES_PAGE_SIZE) {
    return recent;
  }
  const recentIds = new Set(recent.map((message) => message.id));
  const oldestRecentAt = recent[0]?.created_at ?? "";
  const olderCached = cached.filter(
    (message) =>
      !recentIds.has(message.id) && message.created_at < oldestRecentAt,
  );
  return sortGroupMessages([...olderCached, ...recent]);
}

export function useGroupMessages(groupId: string | undefined) {
  const queryClient = useQueryClient();
  const viewerKey = useGroupViewerKey();
  const [olderExhaustedGroupId, setOlderExhaustedGroupId] = useState<
    string | null
  >(null);
  const [loadingOlderGroupId, setLoadingOlderGroupId] = useState<
    string | null
  >(null);
  const query = useQuery({
    queryKey: groupMessagesKey(groupId || "", viewerKey),
    queryFn: async () => {
      if (!groupId) return [];

      const messages = await SocialGroupInteractionsService.getGroupMessages(
        groupId,
        GROUP_MESSAGES_PAGE_SIZE,
        0,
      );
      const cached = queryClient.getQueryData<GroupMessage[]>(
        QUERY_KEYS.community.groupMessages(groupId),
      );
      return mergeRecentGroupMessagesPage(messages as GroupMessage[], cached);
    },
    enabled: !!groupId,
    staleTime: 30 * 1000,
  });

  const hasOlderMessages =
    !!groupId &&
    (query.data?.length ?? 0) >= GROUP_MESSAGES_PAGE_SIZE &&
    olderExhaustedGroupId !== groupId;
  const isLoadingOlderMessages = loadingOlderGroupId === groupId;

  const loadOlderMessages = useCallback(async () => {
    if (!groupId || loadingOlderGroupId === groupId) return;
    const queryKey = QUERY_KEYS.community.groupMessages(groupId);
    const current = queryClient.getQueryData<GroupMessage[]>(queryKey) ?? [];
    if (current.length < GROUP_MESSAGES_PAGE_SIZE) return;

    setLoadingOlderGroupId(groupId);
    try {
      // Offset = quantas já estão carregadas a partir da mais recente;
      // realtime/exclusão mantêm o trecho carregado contíguo e o dedupe
      // abaixo absorve qualquer repetição de borda.
      const olderDesc =
        await SocialGroupInteractionsService.getGroupMessages(
          groupId,
          GROUP_MESSAGES_PAGE_SIZE,
          current.length,
        );
      if (olderDesc.length < GROUP_MESSAGES_PAGE_SIZE) {
        setOlderExhaustedGroupId(groupId);
      }
      const knownIds = new Set(current.map((message) => message.id));
      const older = (olderDesc as GroupMessage[]).filter(
        (message) => !knownIds.has(message.id),
      );
      if (older.length > 0) {
        queryClient.setQueryData<GroupMessage[]>(queryKey, (cached = []) =>
          sortGroupMessages([
            ...older.filter(
              (message) => !cached.some((item) => item.id === message.id),
            ),
            ...cached,
          ]),
        );
      }
    } catch (error: unknown) {
      // Sem marcar esgotado: o botão continua para tentar de novo.
      toast.error(
        getErrorMessage(error, "Não foi possível carregar mensagens anteriores"),
      );
    } finally {
      setLoadingOlderGroupId((currentGroupId) =>
        currentGroupId === groupId ? null : currentGroupId,
      );
    }
  }, [groupId, loadingOlderGroupId, queryClient]);

  useEffect(() => {
    if (!groupId) return;

    const subscription = realtimeService.subscribeToGroupMessages(
      groupId,
      async ({ eventType, row }) => {
        if (typeof row.id !== "string") return;

        const queryKey = groupMessagesKey(groupId, viewerKey);
        if (eventType === "DELETE") {
          queryClient.setQueryData<GroupMessage[]>(queryKey, (current = []) =>
            current.filter((message) => message.id !== row.id),
          );
          return;
        }

        let fullMessage: Record<string, unknown> | null;
        try {
          fullMessage = await GroupService.getGroupMessageById(row.id);
        } catch {
          // Onda 291B: falha ao enriquecer != mensagem inexistente.
          // Reconcilia pela lista (refetch = retry) em vez de perder o
          // evento em silencio ou deixar rejeicao nao tratada.
          queryClient.invalidateQueries({ queryKey });
          return;
        }
        if (!fullMessage) {
          // Sumiu/invisivel entre o evento e a busca: reconcilia.
          queryClient.invalidateQueries({ queryKey });
          return;
        }

        const message = fullMessage as unknown as GroupMessage;
        queryClient.setQueryData<GroupMessage[]>(queryKey, (current = []) => {
          const withoutCurrentVersion = current.filter(
            (item) => item.id !== message.id,
          );

          // Sem corte: mensagem nova não pode descartar o histórico
          // anterior já carregado pelo usuário.
          return sortGroupMessages([...withoutCurrentVersion, message]);
        });
      },
    );

    return () => subscription.unsubscribe();
  }, [groupId, queryClient, viewerKey]);

  return {
    ...query,
    hasOlderMessages,
    isLoadingOlderMessages,
    loadOlderMessages,
  };
}

// Hook for send mensagem
// ✅ SSOT Regra 1 - Migrado para activeProfile.id (contexto social: sender)
export function useSendGroupMessage() {
  const queryClient = useQueryClient();
  const { activeProfile } = useSessionContext();

  return useMutation({
    mutationFn: async ({
      groupId,
      content,
      messageType,
      mediaUrl,
      mediaMimeType,
      audioDurationSeconds,
      metadata,
    }: {
      groupId: string;
      content: string;
      messageType?: "text" | "image" | "audio";
      mediaUrl?: string;
      mediaMimeType?: string;
      audioDurationSeconds?: number;
      metadata?: Record<string, unknown>;
    }) => {
      if (!activeProfile) {
        throw new Error("Usuário não autenticado");
      }

      // ✅ Contrato: sendGroupMessage(data, userId?) - userId é auth user_id, service resolve profile
      const result = await SocialGroupInteractionsService.sendGroupMessage(
        {
          groupId,
          content: content.trim(),
          messageType,
          mediaUrl,
          mediaMimeType,
          audioDurationSeconds,
          metadata,
        },
      );

      if (!result.success) {
        throw new Error(result.error || "Erro ao enviar mensagem");
      }

      return result.message;
    },
    onSuccess: (_, { groupId }) => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.community.groupMessages(groupId),
      });
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Error send mensagem"));
    },
  });
}

// Hook for entrar no grupo
// ✅ SSOT Regra 1 - Migrado para activeProfile.id (contexto social: join group)
export function useJoinGroup() {
  const queryClient = useQueryClient();
  const { activeProfile } = useSessionContext();

  return useMutation({
    mutationFn: async (groupId: string) => {
      if (!activeProfile) throw new Error("Usuário não autenticado");

      // The database fixes the role to member and validates local eligibility.
      const result = await SocialGroupInteractionsService.joinGroup(
        groupId,
      );

      if (!result.success) {
        throw new Error(result.error || "Erro ao entrar no grupo");
      }

      return result;
    },
    onSuccess: (_, groupId) => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.community.groupMembers(groupId),
      });
      queryClient.invalidateQueries({
        queryKey: ["group-membership", groupId, activeProfile?.id],
      });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.community.group(groupId),
      });

      toast.success("Você entrou no grupo!");
    },
    onError: (error: unknown) => {
      toast.error(friendlyGroupJoinError(error));
    },
  });
}

// Hook for sair do grupo
// ✅ SSOT Regra 1 - Migrado para activeProfile.id (contexto social: leave group)
export function useLeaveGroup() {
  const queryClient = useQueryClient();
  const { activeProfile } = useSessionContext();

  return useMutation({
    mutationFn: async (groupId: string) => {
      if (!activeProfile) throw new Error("Usuário não autenticado");

      // ✅ Contrato: leaveGroup(groupId, userId?) - userId é auth user_id, service resolve profile
      const result = await SocialGroupInteractionsService.leaveGroup(
        groupId,
      );

      if (!result.success) {
        throw new Error(result.error || "Erro ao sair do grupo");
      }

      return result;
    },
    onSuccess: (_, groupId) => {
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.community.groupMembers(groupId),
      });
      queryClient.invalidateQueries({
        queryKey: ["group-membership", groupId, activeProfile?.id],
      });
      queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.community.group(groupId),
      });

      toast.success("Você saiu do grupo");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Error sair do grupo"));
    },
  });
}

export function useUpdateGroupMemberRole() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      groupId,
      memberProfileId,
      role,
    }: {
      groupId: string;
      memberProfileId: string;
      role: "admin" | "moderator" | "member";
    }) => {
      const result = await SocialGroupInteractionsService.updateGroupMemberRole(groupId, memberProfileId, role);
      if (!result.success) {
        throw new Error(result.error || "Erro ao atualizar função");
      }
      return result;
    },
    onSuccess: (_, { groupId }) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.community.groupMembers(groupId) });
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Erro ao atualizar função"));
    },
  });
}

export function useDeleteGroupMessage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ groupId, messageId }: { groupId: string; messageId: string }) => {
      const result = await SocialGroupInteractionsService.deleteGroupMessage(messageId);
      if (!result.success) {
        throw new Error(result.error || "Erro ao remover mensagem");
      }
      return result;
    },
    onSuccess: (_, { groupId }) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.community.groupMessages(groupId) });
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Erro ao remover mensagem"));
    },
  });
}

export function useUpdateGroupMessage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      groupId,
      messageId,
      content,
    }: {
      groupId: string;
      messageId: string;
      content: string;
    }) => {
      const result = await SocialGroupInteractionsService.updateGroupMessage(messageId, content);
      if (!result.success) {
        throw new Error(result.error || "Erro ao editar mensagem");
      }
      return result;
    },
    onSuccess: (_, { groupId }) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.community.groupMessages(groupId) });
      toast.success("Mensagem atualizada");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Erro ao editar mensagem"));
    },
  });
}

export function useReportGroupMessage() {
  return useMutation({
    mutationFn: async ({
      messageId,
      reason,
      details,
    }: {
      messageId: string;
      reason: string;
      details?: string;
    }) => {
      const result = await SocialGroupInteractionsService.reportGroupMessage(messageId, reason, details);
      if (!result.success) {
        throw new Error(result.error || "Erro ao denunciar mensagem");
      }
      return result;
    },
    onSuccess: () => {
      toast.success("Denúncia enviada para moderação");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Erro ao denunciar mensagem"));
    },
  });
}

export function useToggleGroupMessageLike(groupId: string) {
  const queryClient = useQueryClient();
  const viewerKey = useGroupViewerKey();
  const queryKey = groupMessagesKey(groupId, viewerKey);

  return useMutation({
    mutationFn: async (messageId: string) => {
      const result = await SocialGroupInteractionsService.toggleGroupMessageLike(
        messageId,
      );
      if (!result.success || !result.state) {
        throw new Error(result.error || "Erro ao reagir a mensagem");
      }
      return result.state;
    },
    onMutate: async (messageId) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<GroupMessage[]>(queryKey);
      queryClient.setQueryData<GroupMessage[]>(queryKey, (current = []) =>
        current.map((message) => {
          if (message.id !== messageId) return message;
          const isLiked = Boolean(message.is_liked);
          return {
            ...message,
            is_liked: !isLiked,
            likes_count: nextLikeCount(message.likes_count, isLiked),
          };
        }),
      );
      return { previous };
    },
    onError: (error: unknown, _messageId, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toast.error(getErrorMessage(error, "Erro ao reagir a mensagem"));
    },
    onSuccess: (state) => {
      queryClient.setQueryData<GroupMessage[]>(queryKey, (current = []) =>
        current.map((message) =>
          message.id === state.message_id
            ? {
                ...message,
                likes_count: sanitizePostCount(Number(state.likes_count)),
                is_liked: Boolean(state.is_liked),
              }
            : message,
        ),
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useGroupMessageReports(groupId: string | undefined, enabled: boolean) {
  const viewerKey = useGroupViewerKey();
  return useQuery({
    queryKey: ["group-message-reports", groupId, viewerKey],
    queryFn: async () => {
      if (!groupId) return { items: [], hasMore: false };
      return SocialGroupInteractionsService.getGroupMessageReports(groupId);
    },
    enabled: !!groupId && enabled,
    staleTime: 30 * 1000,
  });
}

export function useUpdateGroupMessageReportStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      groupId,
      reportId,
      status,
    }: {
      groupId: string;
      reportId: string;
      status: "reviewing" | "resolved" | "dismissed";
    }) => {
      const result = await SocialGroupInteractionsService.updateGroupMessageReportStatus(
        reportId,
        status,
      );
      if (!result.success) {
        throw new Error(result.error || "Erro ao atualizar denúncia");
      }
      return result;
    },
    onSuccess: (_, { groupId }) => {
      queryClient.invalidateQueries({ queryKey: ["group-message-reports", groupId] });
      toast.success("Status da denúncia atualizado");
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, "Erro ao atualizar denúncia"));
    },
  });
}
