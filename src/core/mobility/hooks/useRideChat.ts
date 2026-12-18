/**
 * useRideChat - canonical ride chat runtime.
 *
 * SSOT: ride_chats/ride_chat_messages -> ChatService -> hook -> UI.
 * Writes are server-owned and sender identity is derived from the active Profile.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { logger } from "@/shared/utils/logger";
import {
  ChatService,
  type ChatMessage,
  type RideChat,
} from "@/core/mobility/services/ChatService";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";


function mergeMessages(
  current: ChatMessage[],
  incoming: ChatMessage | ChatMessage[],
): ChatMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of Array.isArray(incoming) ? incoming : [incoming]) {
    byId.set(message.id, message);
  }

  return Array.from(byId.values()).sort((left, right) => {
    const byTime =
      new Date(left.created_at).getTime() - new Date(right.created_at).getTime();
    return byTime !== 0 ? byTime : left.id.localeCompare(right.id);
  });
}

interface UseRideChatOptions {
  rideId: string;
  enabled?: boolean;
}

export function useRideChat({
  rideId,
  enabled = true,
}: UseRideChatOptions) {
  const [chat, setChat] = useState<RideChat | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Falha de envio nao e falha de carga: o dialogo exibe `error` como
  // "Erro ao carregar chat" e desabilita o input por ele. Misturar os
  // dois travava o chat apos um erro transitorio de envio.
  const [sendError, setSendError] = useState<string | null>(null);
  const rideIdRef = useRef(rideId);
  rideIdRef.current = rideId;
  const chatIdRef = useRef<string | null>(null);

  useEffect(() => {
    // Trocar de corrida (ou desabilitar) descarta o estado da anterior
    // antes de qualquer leitura: sem isso o historico novo era mesclado
    // sobre as mensagens da corrida velha e as duas apareciam juntas.
    setChat(null);
    chatIdRef.current = null;
    setMessages([]);
    setError(null);
    setSendError(null);

    if (!enabled || !rideId.trim()) {
      setLoading(false);
      return;
    }

    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;
    setLoading(true);

    void (async () => {
      try {
        const existingChat = await ChatService.getChatByRideId(rideId);
        const chatData = existingChat ?? (await ChatService.createChat(rideId));
        if (!active) return;
        if (chatData.ride_id !== rideId) {
          throw new Error("Resposta invalida ao carregar chat da corrida");
        }

        setChat(chatData);
        chatIdRef.current = chatData.id;

        subscription = ChatService.subscribeToMessages(chatData.id, (message) => {
          if (!active) return;
          setMessages((current) => mergeMessages(current, message));
        });

        const initialMessages = await ChatService.getMessages(chatData.id);
        if (!active) return;
        if (
          initialMessages.some((message) => message.chat_id !== chatData.id)
        ) {
          throw new Error("Resposta invalida ao carregar mensagens do chat");
        }
        setMessages((current) => mergeMessages(current, initialMessages));
      } catch (err: unknown) {
        if (!active) return;
        logger.error("useRideChat.load", err);
        setChat(null);
        chatIdRef.current = null;
        setMessages([]);
        setError(getFriendlyErrorMessage(err, "Erro ao carregar chat"));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [rideId, enabled]);

  const sendMessage = useCallback(
    async (message: string) => {
      const normalized = message.trim();
      // Sem corrida/texto nao e sucesso: resolver aqui fazia o dialogo
      // apagar o rascunho como se a mensagem tivesse sido enviada.
      if (!rideId.trim() || !normalized) {
        throw new Error("Mensagem nao enviada: corrida ou texto ausente");
      }

      try {
        setSending(true);
        setSendError(null);

        const data = await ChatService.sendMessage({
          ride_id: rideId,
          message: normalized,
        });

        // O envio pode terminar depois da troca de corrida: a mensagem
        // foi enviada a corrida dela, mas nao entra no chat da nova.
        if (
          rideIdRef.current === rideId &&
          (chatIdRef.current === null || data.chat_id === chatIdRef.current)
        ) {
          setMessages((current) => mergeMessages(current, data));
        }
      } catch (err: unknown) {
        logger.error("useRideChat.sendMessage", err);
        if (rideIdRef.current === rideId) {
          setSendError(
            getFriendlyErrorMessage(err, "Erro ao enviar mensagem"),
          );
        }
        throw err;
      } finally {
        setSending(false);
      }
    },
    [rideId],
  );

  const markAsRead = useCallback(async () => {
    if (!rideId) return;

    try {
      await ChatService.markMessagesAsRead(rideId);
    } catch (err) {
      logger.error("useRideChat.markAsRead", err);
    }
  }, [rideId]);

  return {
    chat,
    messages,
    loading,
    sending,
    error,
    sendError,
    sendMessage,
    markAsRead,
  };
}
