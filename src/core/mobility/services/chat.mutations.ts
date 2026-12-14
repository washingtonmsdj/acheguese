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

export async function sendMessage(input: SendMessageInput): Promise<ChatMessage> {
  const message = input.message.trim();
  if (!message) throw new Error("Mensagem nao pode estar vazia");

  const { data, error } = await chatRpc.rpc<Record<string, unknown>>(
    "send_ride_chat_message",
    {
      p_ride_id: input.ride_id,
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
  // and query paths apply (ondas 37/38). An unproven answer is an
  // honest failure, never a cast.
  const sentMessage = resolveChatMessageRow(data);
  if (!sentMessage) throw new Error("Resposta invalida ao enviar mensagem");

  return sentMessage;
}

export async function markMessagesAsRead(rideId: string): Promise<void> {
  const { error } = await chatRpc.rpc<number>(
    "mark_ride_chat_messages_read",
    { p_ride_id: rideId },
  );

  if (error) {
    logger.error("chat.mutations.markMessagesAsRead", error);
    throw error;
  }
}

export async function createChat(rideId: string): Promise<RideChat> {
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
