import { useCallback, useEffect, useRef, useState } from "react";

import {
  communityDirectMessagingService,
  type CommunityDirectMessage,
  type CommunityDirectMessageCursor,
  type CommunityDirectReportReason,
  type CommunityDirectThreadCursor,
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
  // Dono do estado publicado (onda 319B): o reset por profileId roda em
  // efeito, depois do paint, então sem amarra o primeiro render do perfil
  // novo expunha conversas/mensagens/erro do anterior — e trocar de
  // conversa exibia as mensagens da thread anterior como da aberta.
  // Conversas e erro são do perfil; mensagens, do par perfil:thread.
  const [conversationsOwnerId, setConversationsOwnerId] = useState<
    string | null
  >(null);
  const [messagesOwnerKey, setMessagesOwnerKey] = useState<string | null>(null);
  const [errorOwnerId, setErrorOwnerId] = useState<string | null>(null);
  const conversationsOwnerRef = useRef<string | null>(null);
  const messagesOwnerRef = useRef<string | null>(null);

  const adoptConversations = useCallback(
    (ownerProfileId: string, items: CommunityDirectThreadPreview[]) => {
      conversationsOwnerRef.current = ownerProfileId;
      setConversationsOwnerId(ownerProfileId);
      setConversations(items);
    },
    [],
  );
  const adoptMessages = useCallback(
    (
      ownerKey: string,
      items: CommunityDirectMessage[],
      cursor: CommunityDirectMessageCursor | null,
    ) => {
      messagesOwnerRef.current = ownerKey;
      setMessagesOwnerKey(ownerKey);
      setMessages(items);
      setMessageCursor(cursor);
    },
    [],
  );
  const publishError = useCallback((ownerProfileId: string, message: string) => {
    setErrorOwnerId(ownerProfileId);
    setError(message);
  }, []);
  const clearError = useCallback(() => {
    setErrorOwnerId(null);
    setError(null);
  }, []);

  // Badge da lista acompanha a leitura já confirmada no servidor; sem
  // isto ele seguia mostrando não-lidas até o próximo fetchConversations.
  // Só zera a conversa confirmada (id único: troca de perfil não acerta
  // conversa alheia) e nunca antes do ack do markThreadRead.
  const clearThreadUnread = useCallback((threadId: string) => {
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === threadId && conversation.unread_count !== 0
          ? { ...conversation, unread_count: 0 }
          : conversation,
      ),
    );
  }, []);
  // Cursor da lista amarrado ao perfil que o produziu: trocar de conta
  // nunca pagina com cursor alheio nem aplica página antiga.
  const [conversationCursor, setConversationCursor] = useState<{
    profileId: string;
    cursor: CommunityDirectThreadCursor;
  } | null>(null);
  const [isLoadingOlderConversations, setIsLoadingOlderConversations] =
    useState(false);
  const [olderConversationsError, setOlderConversationsError] = useState<
    string | null
  >(null);
  const currentProfileRef = useRef(profileId);
  currentProfileRef.current = profileId;

  const fetchConversations = useCallback(async () => {
    if (!profileId) return;
    const seq = ++conversationsSeqRef.current;
    setIsLoading(true);
    clearError();
    try {
      const page =
        await communityDirectMessagingService.listConversationPreviews({
          profileId,
          limit: 50,
        });
      if (seq !== conversationsSeqRef.current) return;
      adoptConversations(profileId, page.items);
      setConversationCursor(
        page.nextCursor ? { profileId, cursor: page.nextCursor } : null,
      );
      setOlderConversationsError(null);
    } catch (caught) {
      if (seq !== conversationsSeqRef.current) return;
      // Falha de perfil novo adota o dono com lista vazia (erro ≠ caixa
      // alheia); recarga que falha no mesmo perfil preserva as conversas
      // (erro ≠ vazio).
      if (conversationsOwnerRef.current !== profileId) {
        adoptConversations(profileId, []);
      }
      publishError(
        profileId,
        getFriendlyErrorMessage(caught, "Erro ao buscar conversas"),
      );
    } finally {
      if (seq === conversationsSeqRef.current) setIsLoading(false);
    }
  }, [adoptConversations, clearError, profileId, publishError]);

  const loadOlderConversations = useCallback(async () => {
    if (
      !profileId ||
      !conversationCursor ||
      conversationCursor.profileId !== profileId ||
      isLoadingOlderConversations
    ) {
      return;
    }
    setIsLoadingOlderConversations(true);
    try {
      const page =
        await communityDirectMessagingService.listConversationPreviews({
          profileId,
          limit: 50,
          cursor: conversationCursor.cursor,
        });
      if (currentProfileRef.current !== profileId) return;
      setConversations((current) => {
        const knownIds = new Set(current.map((item) => item.id));
        return [
          ...current,
          ...page.items.filter((item) => !knownIds.has(item.id)),
        ];
      });
      setConversationCursor(
        page.nextCursor ? { profileId, cursor: page.nextCursor } : null,
      );
      setOlderConversationsError(null);
    } catch (caught) {
      if (currentProfileRef.current !== profileId) return;
      // Erro ≠ fim da lista: mantém conversas e cursor para retry.
      setOlderConversationsError(
        getFriendlyErrorMessage(
          caught,
          "Erro ao buscar conversas anteriores",
        ),
      );
    } finally {
      if (currentProfileRef.current === profileId) {
        setIsLoadingOlderConversations(false);
      }
    }
  }, [conversationCursor, isLoadingOlderConversations, profileId]);

  const fetchMessages = useCallback(
    async (threadId: string): Promise<boolean> => {
      if (!profileId) return false;
      const seq = ++messagesSeqRef.current;
      olderSeqRef.current += 1;
      setIsLoadingOlder(false);
      activeThreadIdRef.current = threadId;
      setActiveThreadId(threadId);
      setIsLoading(true);
      clearError();
      try {
        const page = await communityDirectMessagingService.listMessagePage({
          profileId,
          threadId,
          limit: 50,
        });
        if (seq !== messagesSeqRef.current) return false;
        adoptMessages(`${profileId}:${threadId}`, page.items, page.nextCursor);
        try {
          await communityDirectMessagingService.markThreadRead(
            profileId,
            threadId,
          );
          clearThreadUnread(threadId);
        } catch (caught) {
          // Mensagens carregaram; só a marcação de leitura falhou — não
          // apaga o histórico nem afirma leitura.
          if (seq === messagesSeqRef.current) {
            publishError(
              profileId,
              `Erro ao marcar mensagens como lidas: ${getFriendlyErrorMessage(caught, "tente novamente")}`,
            );
          }
        }
      } catch (caught) {
        if (seq !== messagesSeqRef.current) return false;
        if (messagesOwnerRef.current !== `${profileId}:${threadId}`) {
          adoptMessages(`${profileId}:${threadId}`, [], null);
        }
        publishError(
          profileId,
          getFriendlyErrorMessage(caught, "Erro ao buscar mensagens"),
        );
        return false;
      } finally {
        if (seq === messagesSeqRef.current) setIsLoading(false);
      }
      return true;
    },
    [adoptMessages, clearError, clearThreadUnread, profileId, publishError],
  );

  const loadOlderMessages = useCallback(async (): Promise<boolean> => {
    // Já carregando é no-op, não falha; sem dono/thread/cursor não há o que
    // carregar. O retorno diz a verdade para a UI não fingir sucesso.
    if (isLoadingOlder) return true;
    if (!profileId || !activeThreadId || !messageCursor) {
      return false;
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
        messagesSeq !== messagesSeqRef.current ||
        messagesOwnerRef.current !== `${profileId}:${activeThreadId}`
      ) {
        return false;
      }
      setMessages((current) => {
        const knownIds = new Set(current.map((message) => message.id));
        return [
          ...page.items.filter((message) => !knownIds.has(message.id)),
          ...current,
        ];
      });
      setMessageCursor(page.nextCursor);
      return true;
    } catch (caught) {
      if (
        seq === olderSeqRef.current &&
        messagesSeq === messagesSeqRef.current
      ) {
        publishError(
          profileId,
          getFriendlyErrorMessage(caught, "Erro ao buscar mensagens anteriores"),
        );
      }
      return false;
    } finally {
      if (seq === olderSeqRef.current) setIsLoadingOlder(false);
    }
  }, [activeThreadId, isLoadingOlder, messageCursor, profileId, publishError]);

  const createOrGetConversation = useCallback(
    async (
      postContext: PostContext,
      participantId: string,
    ): Promise<string | null> => {
      if (!profileId || !communityId) return null;
      clearError();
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
        publishError(
          profileId,
          getFriendlyErrorMessage(caught, "Erro ao criar conversa"),
        );
        return null;
      }
    },
    [clearError, communityId, isStillOwner, profileId, publishError],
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
        if (isStillOpenThread(profileId, threadId) && messagesOwnerRef.current === `${profileId}:${threadId}`) {
          setMessages((current) =>
            current.some((item) => item.id === message.id)
              ? current
              : [...current, message],
          );
        } else if (isStillOwner(profileId)) {
          // Sem histórico do dono/conversa vigente, a mensagem confirmada
          // substitui a lista em vez de anexar à de outra conversa.
          adoptMessages(`${profileId}:${threadId}`, [message], null);
        }
        return isStillOwner(profileId);
      } catch (caught) {
        if (isStillOwner(profileId)) {
          publishError(
            profileId,
            getFriendlyErrorMessage(caught, "Erro ao enviar mensagem"),
          );
        }
        return false;
      }
    },
    [adoptMessages, isStillOpenThread, isStillOwner, profileId, publishError],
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
          publishError(
            profileId,
            getFriendlyErrorMessage(caught, "Erro ao denunciar conversa"),
          );
        }
        return false;
      }
    },
    [isStillOwner, profileId, publishError],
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
          publishError(
            profileId,
            getFriendlyErrorMessage(caught, "Erro ao bloquear conversa"),
          );
        }
        return false;
      }
    },
    [fetchConversations, isStillOwner, profileId, publishError],
  );

  // Conversa saiu da tela: encerra a assinatura realtime para mensagens
  // novas nao serem marcadas como lidas sem o usuario estar vendo a thread.
  const clearActiveThread = useCallback(() => {
    setActiveThreadId(null);
  }, []);

  useEffect(() => {
    // Troca de conta invalida qualquer leitura em voo da conta anterior
    // e desadota o estado publicado (319B).
    conversationsSeqRef.current += 1;
    messagesSeqRef.current += 1;
    olderSeqRef.current += 1;
    conversationsOwnerRef.current = null;
    messagesOwnerRef.current = null;
    setConversationsOwnerId(null);
    setMessagesOwnerKey(null);
    setConversations([]);
    setConversationCursor(null);
    setOlderConversationsError(null);
    setIsLoadingOlderConversations(false);
    setMessages([]);
    setMessageCursor(null);
    setActiveThreadId(null);
    clearError();
  }, [clearError, profileId]);

  useEffect(() => {
    if (!profileId || !activeThreadId) return;

    const subscription = communityDirectMessagingService.subscribeToMessages(
      activeThreadId,
      (message) => {
        // Cleanup não cancela evento já entregue: dono/conversa do canal
        // precisam seguir vigentes, a mensagem ser desta thread e o
        // histórico publicado ser deste dono/conversa (319B).
        if (
          !isStillOpenThread(profileId, activeThreadId) ||
          message.thread_id !== activeThreadId ||
          messagesOwnerRef.current !== `${profileId}:${activeThreadId}`
        ) {
          return;
        }
        setMessages((current) =>
          current.some((item) => item.id === message.id)
            ? current
            : [...current, message],
        );
        if (message.sender_profile_id !== profileId) {
          // Badge só zera com a leitura confirmada; falha mantém o
          // contador honesto até a próxima reconciliação da lista.
          void communityDirectMessagingService
            .markThreadRead(profileId, activeThreadId)
            .then(() => clearThreadUnread(activeThreadId))
            .catch(() => undefined);
        }
      },
    );

    return () => subscription.unsubscribe();
  }, [activeThreadId, clearThreadUnread, isStillOpenThread, profileId]);

  const conversationsVisible =
    profileId !== undefined && conversationsOwnerId === profileId;
  const messagesVisible =
    profileId !== undefined &&
    activeThreadId !== null &&
    messagesOwnerKey === `${profileId}:${activeThreadId}`;

  return {
    conversations: conversationsVisible ? conversations : [],
    messages: messagesVisible ? messages : [],
    // Dono anterior divergente = pendente, nunca vazio definitivo.
    // Superfície nunca carregada (ex.: modal só busca mensagens) não
    // fica "carregando" para sempre.
    isLoading:
      profileId !== undefined &&
      (isLoading ||
        (conversationsOwnerId !== null && !conversationsVisible) ||
        (activeThreadId !== null &&
          messagesOwnerKey !== null &&
          !messagesVisible)),
    isLoadingOlder: messagesVisible && isLoadingOlder,
    hasOlderMessages: messagesVisible && messageCursor !== null,
    error: profileId !== undefined && errorOwnerId === profileId ? error : null,
    hasOlderConversations:
      conversationCursor !== null &&
      conversationCursor.profileId === profileId,
    isLoadingOlderConversations,
    olderConversationsError:
      conversationCursor?.profileId === profileId
        ? olderConversationsError
        : null,
    fetchConversations,
    loadOlderConversations,
    fetchMessages,
    clearActiveThread,
    loadOlderMessages,
    createOrGetConversation,
    sendMessage,
    reportConversation,
    deactivateConversation,
  };
}
