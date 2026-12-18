/**
 * Chat mutations - SSOT.
 *
 * All writes are server-owned. The browser never supplies sender identity
 * or mutates read receipts directly.
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { resolveChatMessageRow, resolveRideChatRow } from "./chatMessage";
import type { ChatMessage, RideChat, SendMessageInput } from "./chat.types";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type RpcResult<T> = {
  data: T | null;
  error: ErrorLike;
};

type ChatRpcClient = {
  rpc<T = unknown>(
    functionName: string,
    args?: Record<string, unknown>,
  ): Promise<RpcResult<T>>;
};

const chatRpc = supabase as unknown as ChatRpcClient;

const MAX_CHAT_MESSAGE_LENGTH = 2000;

function requireRideId(rideId: string): string {
  const normalized = rideId.trim();
  if (!normalized) throw new Error("Corrida nao informada");
  return normalized;
}

export async function sendMessage(input: SendMessageInput): Promise<ChatMessage> {
  const rideId = requireRideId(input.ride_id);
  const message = input.message.trim();
  if (!message) throw new Error("Mensagem nao pode estar vazia");
  if (message.length > MAX_CHAT_MESSAGE_LENGTH) {
    throw new Error("Mensagem acima do tamanho permitido");
  }

  const { data, error } = await chatRpc.rpc<Record<string, unknown>>(
    "send_ride_chat_message",
    {
      p_ride_id: rideId,
      p_message: message,
    },
  );

  if (error) {
    logger.error("chat.mutations.sendMessage", error);
    throw error;
  }
  if (!data) throw new Error("Resposta vazia ao enviar mensagem");

  // The RPC answers jsonb: the row only becomes the official message
  // after proving the stored contract — the same barrier the realtime
  // and query paths apply (ondas 37/38) — AND that it is the receipt of
  // this send: the server inserts exactly the trimmed text as a common
  // (non-system), unread row, so a receipt with other text, a system
  // flag, or a read_at (even a dirty one the barrier would soften to
  // null) is not proof this message was stored. An unproven answer is
  // an honest failure, never a cast.
  const sentMessage = resolveChatMessageRow(data);
  if (
    !sentMessage ||
    sentMessage.message !== message ||
    sentMessage.is_system_message !== false ||
    data.read_at !== null
  ) {
    throw new Error("Resposta invalida ao enviar mensagem");
  }

  return sentMessage;
}

export async function markMessagesAsRead(rideId: string): Promise<void> {
  const normalizedRideId = requireRideId(rideId);
  const { data, error } = await chatRpc.rpc<number>(
    "mark_ride_chat_messages_read",
    { p_ride_id: normalizedRideId },
  );

  if (error) {
    logger.error("chat.mutations.markMessagesAsRead", error);
    throw error;
  }

  // The RPC returns how many messages it marked (integer >= 0, 0 when
  // there is no chat yet). No proven count, no proven success: a null
  // or malformed answer must not read as "messages marked as read".
  if (typeof data !== "number" || !Number.isInteger(data) || data < 0) {
    throw new Error("Resposta invalida ao marcar mensagens como lidas");
  }
}

export async function createChat(rawRideId: string): Promise<RideChat> {
  const rideId = requireRideId(rawRideId);
  const { data, error } = await chatRpc.rpc<Record<string, unknown>>(
    "ensure_ride_chat",
    { p_ride_id: rideId },
  );

  if (error) {
    logger.error("chat.mutations.createChat", error);
    throw error;
  }
  if (!data) throw new Error("Resposta vazia ao criar chat");

  // The RPC answers jsonb: the row only becomes the official chat after
  // proving the stored contract and its binding to the requested ride
  // (onda38). An unproven or mismatched answer is an honest failure,
  // never a cast.
  const chat = resolveRideChatRow(data);
  if (!chat || chat.ride_id !== rideId) {
    throw new Error("Resposta invalida ao criar chat");
  }

  return chat;
}
