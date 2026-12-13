/**
 * Mobility chat canonical API.
 *
 * Query/mutation persistence stays split by responsibility; the service class
 * lives in this public owner instead of a parallel `.impl` file.
 */

import * as chatMutations from "./chat.mutations";
import * as chatQueries from "./chat.queries";
import { resolveChatMessageRow } from "./chatMessage";
import type { ChatMessage, RideChat, SendMessageInput } from "./chat.types";
import { realtimeService, type RealtimeSubscription } from "@/core/realtime";

export { getChatByRideId, getMessages } from "./chat.queries";
export { sendMessage, markMessagesAsRead, createChat } from "./chat.mutations";

export type {
  RideChat,
  ChatMessage,
  SendMessageInput,
  Conversation,
  CreateMessageData,
} from "./chat.types";

export class ChatService {
  static async getChatByRideId(rideId: string): Promise<RideChat | null> {
    return chatQueries.getChatByRideId(rideId);
  }

  static async getMessages(chatId: string): Promise<ChatMessage[]> {
    return chatQueries.getMessages(chatId);
  }

  static async sendMessage(input: SendMessageInput): Promise<ChatMessage> {
    return chatMutations.sendMessage(input);
  }

  static async markMessagesAsRead(rideId: string): Promise<void> {
    await chatMutations.markMessagesAsRead(rideId);
  }

  static async createChat(rideId: string): Promise<RideChat> {
    return chatMutations.createChat(rideId);
  }

  static subscribeToMessages(
    chatId: string,
    onMessage: (message: ChatMessage) => void,
  ): RealtimeSubscription {
    return realtimeService.subscribe("mobility.ride-chat-messages", {
      filterValues: { chatId },
      onEvent: ({ row }) => {
        // The realtime row is an untyped record: it only becomes a chat
        // message through the fail-closed barrier, and only when it is
        // proven to belong to the chat this subscription is bound to.
        const message = resolveChatMessageRow(row);
        if (!message || message.chat_id !== chatId) return;
        onMessage(message);
      },
    });
  }
}
