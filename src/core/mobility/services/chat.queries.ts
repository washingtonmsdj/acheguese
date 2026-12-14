/**
 * Chat queries - SSOT.
 *
 * Read operations for ride chat.
 */

import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { resolveChatMessageRow, resolveRideChatRow } from "./chatMessage";
import type { ChatMessage, RideChat } from "./chat.types";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type SingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
  count?: number | null;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
};

type ChatQueriesDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const chatQueriesDb = supabase as unknown as ChatQueriesDbClient;

const RIDE_CHAT_SELECT = "id, ride_id, created_at, updated_at";
const RIDE_CHAT_MESSAGE_SELECT =
  "id, chat_id, sender_profile_id, message, is_system_message, read_at, created_at";

export async function getChatByRideId(rideId: string): Promise<RideChat | null> {
  try {
    const { data, error } = await chatQueriesDb
      .from<Record<string, unknown>>("ride_chats")
      .select(RIDE_CHAT_SELECT)
      .eq("ride_id", rideId)
      .maybeSingle();

    if (error) {
      logger.error("chat.queries.getChatByRideId", error);
      throw error;
    }

    // The row only becomes the official chat after proving the stored
    // contract and its binding to the requested ride. An unproven or
    // mismatched row is treated as absent: the caller falls back to the
    // server-owned ensure RPC, whose answer is proven as well (onda38).
    const chat = resolveRideChatRow(data);
    if (!chat || chat.ride_id !== rideId) return null;

    return chat;
  } catch (error) {
    logger.error("chat.queries.getChatByRideId", error);
    throw error;
  }
}

export async function getMessages(chatId: string): Promise<ChatMessage[]> {
  try {
    const { data, error } = await chatQueriesDb
      .from<Record<string, unknown>>("ride_chat_messages")
      .select(RIDE_CHAT_MESSAGE_SELECT)
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });

    if (error) {
      logger.error("chat.queries.getMessages", error);
      throw error;
    }

    // Every row has to prove the stored contract and its binding to the
    // requested chat before it becomes an official message — the same
    // barrier the realtime path applies (onda37). Unproven rows are
    // dropped, never cast (onda38).
    return (data ?? []).flatMap((row) => {
      const message = resolveChatMessageRow(row);
      return message && message.chat_id === chatId ? [message] : [];
    });
  } catch (error) {
    logger.error("chat.queries.getMessages", error);
    throw error;
  }
}
