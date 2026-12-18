import { useCallback, useEffect, useRef, useState } from "react";

import {
  communityDirectMessagingService,
  type CommunityDirectMessage,
  type CommunityDirectMessageCursor,
  type CommunityDirectReportReason,
  type CommunityDirectThreadPreview,
} from "@/core/messaging";
import { useSessionContext } from "@/core/session";
import { createDmSendGuard } from "@/core/messaging/sendGuard";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

interface PostContext {
  id: string;
  title: string;
  imageUrl?: string;
  type: "civic_report" | "achado" | "recomendacao" | "alerta";
}

export function useCommunityDirectMessages(communityId?: string) {
  const { activeProfile } = useSessionContext();
  const profileId = activeProfile?.id;
  const [conversations, setConversations] = useState<
    CommunityDirectThreadPreview[]
  >([]);
  const [messages, setMessages] = useState<CommunityDirectMessage[]>([]);
  const [messageCursor, setMessageCursor] =
    useState<CommunityDirectMessageCursor | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Sequência por leitura: resposta obsoleta (troca de conta/conversa com
  // fetch em voo) nunca sobrescreve estado, erro ou loading da vigente.
  const conversationsSeqRef = useRef(0);
  const messagesSeqRef = useRef(0);
  const olderSeqRef = useRef(0);
  // Dono/conversa vigentes p/ mutations/realtime em voo (299B).
  const activeProfileIdRef = useRef(profileId);
  const activeThreadIdRef = useRef<string | null>(null);
  if (activeProfileIdRef.current !== profileId) {
    activeProfileIdRef.current = profileId;
    activeThreadIdRef.current = null;
  }
  const isStillOwner = useCallback(
    (ownerProfileId: string) => activeProfileIdRef.current === ownerProfileId,
    [],
  );
  const isStillOpenThread = useCallback(
    (ownerProfileId: string, threadId: string) =>
      isStillOwner(ownerProfileId) && activeThreadIdRef.current === threadId,
    [isStillOwner],
  );

  const fetchConversations = useCallback(async () => {
    if (!profileId) return;
    const seq = ++conversationsSeqRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const page =
        await communityDirectMessagingService.listConversationPreviews({
          profileId,
          limit: 50,
        });
      if (seq !== conversationsSeqRef.current) return;
      setConversations(page.items);
    } catch (caught) {
      if (seq !== conversationsSeqRef.current) return;
      setError(
        getFriendlyErrorMessage(caught, "Erro ao buscar conversas"),
      );
    } finally {
      if (seq === conversationsSeqRef.current) setIsLoading(false);
    }
  }, [profileId]);

  const fetchMessages = useCallback(
    async (threadId: string) => {
      if (!profileId) return;
      const seq = ++messagesSeqRef.current;
      olderSeqRef.current += 1;
      setIsLoadingOlder(false);
      activeThreadIdRef.current = threadId;
      setActiveThreadId(threadId);
      setIsLoading(true);
      setError(null);
      try {
        const page = await communityDirectMessagingService.listMessagePage({
          profileId,
          threadId,
          limit: 50,
        });
        if (seq !== messagesSeqRef.current) return;
        setMessages(page.items);
        setMessageCursor(page.nextCursor);
        try {
          await communityDirectMessagingService.markThreadRead(
            profileId,
            threadId,
          );
        } catch (caught) {
          // Mensagens carregaram; só a marcação de leitura falhou.
          if (seq === messagesSeqRef.current) {
            setError(
              `Erro ao marcar mensagens como lidas: ${getFriendlyErrorMessage(caught, "tente novamente")}`,
            );
          }
        }
      } catch (caught) {
        if (seq !== messagesSeqRef.current) return;
        setError(
          getFriendlyErrorMessage(caught, "Erro ao buscar mensagens"),
        );
      } finally {
        if (seq === messagesSeqRef.current) setIsLoading(false);
      }
    },
    [profileId],
  );

  const loadOlderMessages = useCallback(async () => {
    if (!profileId || !activeThreadId || !messageCursor || isLoadingOlder) {
      return;
    }
    const seq = ++olderSeqRef.current;
    const messagesSeq = messagesSeqRef.current;
    setIsLoadingOlder(true);
    try {
      const page = await communityDirectMessagingService.listMessagePage({
        profileId,
        threadId: activeThreadId,
        limit: 50,
        cursor: messageCursor,
      });
      if (
        seq !== olderSeqRef.current ||
        messagesSeq !== messagesSeqRef.current
      ) {
        return;
      }
      setMessages((current) => {
        const knownIds = new Set(current.map((message) => message.id));
        return [
          ...page.items.filter((message) => !knownIds.has(message.id)),
          ...current,
        ];
      });
      setMessageCursor(page.nextCursor);
    } catch (caught) {
      if (
        seq === olderSeqRef.current &&
        messagesSeq === messagesSeqRef.current
      ) {
        setError(
          getFriendlyErrorMessage(caught, "Erro ao buscar mensagens anteriores"),
        );
      }
    } finally {
      if (seq === olderSeqRef.current) setIsLoadingOlder(false);
    }
  }, [activeThreadId, isLoadingOlder, messageCursor, profileId]);

  const createOrGetConversation = useCallback(
    async (
      postContext: PostContext,
      participantId: string,
    ): Promise<string | null> => {
      if (!profileId || !communityId) return null;
      setError(null);
      try {
        const threadId =
          await communityDirectMessagingService.createOrGetThread({
            profileId,
            communityId,
            postId: postContext.id,
            recipientProfileId: participantId,
          });
        return isStillOwner(profileId) ? threadId : null;
      } catch (caught) {
        setError(
          getFriendlyErrorMessage(caught, "Erro ao criar conversa"),
        );
        return null;
      }
    },
    [communityId, isStillOwner, profileId],
  );

  const sendGuardRef = useRef(createDmSendGuard());
  const sendMessage = useCallback(
    async (threadId: string, messageText: string) => {
      if (!profileId) return false;
      try {
        // Guard síncrono por conversa: duplo clique não duplica no servidor
        // (a RPC não tem chave de idempotência) e duplicado não é sucesso.
        const outcome = await sendGuardRef.current.runExclusive(
          `${profileId}:${threadId}`,
          () =>
            communityDirectMessagingService.sendMessage({
              profileId,
              threadId,
              body: messageText,
            }),
        );
        if (outcome.status === "duplicate") return false;
        const message = outcome.value;
        if (isStillOpenThread(profileId, threadId)) {
          setMessages((current) =>
            current.some((item) => item.id === message.id)
              ? current
              : [...current, message],
          );
        }
        return isStillOwner(profileId);
      } catch (caught) {
        if (isStillOwner(profileId)) {
          setError(
            getFriendlyErrorMessage(caught, "Erro ao enviar mensagem"),
          );
        }
        return false;
      }
    },
    [isStillOpenThread, isStillOwner, profileId],
  );

  const reportConversation = useCallback(
    async (
      threadId: string,
      reason: CommunityDirectReportReason,
      description?: string,
    ) => {
      if (!profileId) return false;
      try {
        await communityDirectMessagingService.reportThread({
          profileId,
          threadId,
          reason,
          description,
        });
        return true;
      } catch (caught) {
        if (isStillOwner(profileId)) {
          setError(
            getFriendlyErrorMessage(caught, "Erro ao denunciar conversa"),
          );
        }
        return false;
      }
    },
    [isStillOwner, profileId],
  );

  const deactivateConversation = useCallback(
    async (threadId: string) => {
      if (!profileId) return false;
      try {
        await communityDirectMessagingService.setThreadBlocked(
          profileId,
          threadId,
          true,
        );
        // Recarregar com o closure da conta anterior repovoaria a inbox
        // da conta nova com conversas dela.
        if (isStillOwner(profileId)) {
          await fetchConversations();
        }
        return true;
      } catch (caught) {
        if (isStillOwner(profileId)) {
          setError(
            getFriendlyErrorMessage(caught, "Erro ao bloquear conversa"),
          );
        }
        return false;
      }
    },
    [fetchConversations, isStillOwner, profileId],
  );

  useEffect(() => {
    // Troca de conta invalida qualquer leitura em voo da conta anterior.
    conversationsSeqRef.current += 1;
    messagesSeqRef.current += 1;
    olderSeqRef.current += 1;
    setConversations([]);
    setMessages([]);
    setMessageCursor(null);
    setActiveThreadId(null);
    setError(null);
  }, [profileId]);

  useEffect(() => {
    if (!profileId || !activeThreadId) return;

    const subscription = communityDirectMessagingService.subscribeToMessages(
      activeThreadId,
      (message) => {
        // Cleanup não cancela evento já entregue: dono/conversa do canal
        // precisam seguir vigentes e a mensagem ser desta thread.
        if (
          !isStillOpenThread(profileId, activeThreadId) ||
          message.thread_id !== activeThreadId
        ) {
          return;
        }
        setMessages((current) =>
          current.some((item) => item.id === message.id)
            ? current
            : [...current, message],
        );
        if (message.sender_profile_id !== profileId) {
          void communityDirectMessagingService.markThreadRead(
            profileId,
            activeThreadId,
          );
        }
      },
    );

    return () => subscription.unsubscribe();
  }, [activeThreadId, isStillOpenThread, profileId]);

  return {
    conversations,
    messages,
    isLoading,
    isLoadingOlder,
    hasOlderMessages: messageCursor !== null,
    error,
    fetchConversations,
    fetchMessages,
    loadOlderMessages,
    createOrGetConversation,
    sendMessage,
    reportConversation,
    deactivateConversation,
  };
}
