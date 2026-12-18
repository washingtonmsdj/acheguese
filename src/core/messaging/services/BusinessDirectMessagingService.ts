import { z } from "zod/v3";
import { uuidSchema as canonicalUuidSchema } from "@/shared/validation/uuidSchema";

import { supabase } from "@/integrations/supabase";
import { realtimeService, type RealtimeSubscription } from "@/core/realtime";
import { trackError } from "@/shared/utils/errorTracking";
import { normalizeMessagingPageLimit } from "../pageLimit";
import type {
  ConversationInboxPort,
  ConversationInboxQuery,
  CursorPage,
  MessagePageQuery,
  PaginatedMessageThreadPort,
} from "../contracts";
import type {
  BusinessDirectMessage,
  BusinessDirectMessageCursor,
  BusinessDirectReportReason,
  BusinessDirectThreadCursor,
  BusinessDirectThreadPreview,
  CreateBusinessDirectThreadInput,
  SendBusinessDirectMessageInput,
} from "../businessDirectTypes";

const uuidSchema = canonicalUuidSchema();

const threadPreviewSchema = z.object({
  id: uuidSchema,
  business_id: uuidSchema,
  business_name: z.string(),
  business_slug: z.string(),
  business_profile_id: uuidSchema,
  business_avatar_url: z.string(),
  customer_profile_id: uuidSchema,
  customer_name: z.string(),
  customer_avatar_url: z.string(),
  counterparty_profile_id: uuidSchema,
  counterparty_name: z.string(),
  counterparty_avatar_url: z.string(),
  participant_role: z.enum(["customer", "business"]),
  last_message_at: z.string().datetime({ offset: true }),
  last_message_text: z.string(),
  unread_count: z.number().int().nonnegative(),
  blocked_by_me: z.boolean(),
  blocked_by_other: z.boolean(),
  closed_at: z.string().datetime({ offset: true }).nullable(),
  created_at: z.string().datetime({ offset: true }),
});

const messageSchema = z.object({
  id: uuidSchema,
  thread_id: uuidSchema,
  sender_profile_id: uuidSchema,
  body: z.string(),
  is_removed: z.boolean(),
  created_at: z.string().datetime({ offset: true }),
});

function requireUuid(value: string, label: string): void {
  if (!uuidSchema.safeParse(value).success) {
    throw new Error(`Invalid Business Direct Messaging ${label}`);
  }
}

function requireTimestamp(value: string, label: string): void {
  if (Number.isNaN(new Date(value).getTime())) {
    throw new Error(`Invalid Business Direct Messaging ${label}`);
  }
}

function sameUuid(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

// Formato valido nao basta: a linha precisa pertencer ao dono/conversa
// pedidos, senao preview/mensagem alheios entram no estado da conta ativa.
function previewBelongsToProfile(
  row: z.infer<typeof threadPreviewSchema>,
  profileId: string,
): boolean {
  return row.participant_role === "customer"
    ? sameUuid(row.customer_profile_id!, profileId) &&
        sameUuid(row.counterparty_profile_id!, row.business_profile_id!)
    : sameUuid(row.business_profile_id!, profileId) &&
        sameUuid(row.counterparty_profile_id!, row.customer_profile_id!);
}

function toPreview(
  row: z.infer<typeof threadPreviewSchema>,
): BusinessDirectThreadPreview {
  return {
    id: row.id!,
    business_id: row.business_id!,
    business_name: row.business_name!,
    business_slug: row.business_slug!,
    business_profile_id: row.business_profile_id!,
    business_avatar_url: row.business_avatar_url!,
    customer_profile_id: row.customer_profile_id!,
    customer_name: row.customer_name!,
    customer_avatar_url: row.customer_avatar_url!,
    counterparty_profile_id: row.counterparty_profile_id!,
    counterparty_name: row.counterparty_name!,
    counterparty_avatar_url: row.counterparty_avatar_url!,
    participant_role: row.participant_role!,
    last_message_at: row.last_message_at!,
    last_message_text: row.last_message_text!,
    unread_count: row.unread_count!,
    blocked_by_me: row.blocked_by_me!,
    blocked_by_other: row.blocked_by_other!,
    closed_at: row.closed_at ?? null,
    created_at: row.created_at!,
  };
}

function toMessage(
  row: z.infer<typeof messageSchema>,
): BusinessDirectMessage {
  return {
    id: row.id!,
    thread_id: row.thread_id!,
    sender_profile_id: row.sender_profile_id!,
    body: row.body!,
    is_removed: row.is_removed!,
    created_at: row.created_at!,
  };
}

export class BusinessDirectMessagingService
  implements
    ConversationInboxPort<BusinessDirectThreadPreview, BusinessDirectThreadCursor>,
    PaginatedMessageThreadPort<BusinessDirectMessage, BusinessDirectMessageCursor>
{
  async createOrGetThread(
    input: CreateBusinessDirectThreadInput,
  ): Promise<string> {
    requireUuid(input.profileId, "Profile ID");
    requireUuid(input.businessId, "Business ID");

    const { data, error } = await supabase.rpc(
      "create_business_direct_thread",
      {
        p_profile_id: input.profileId,
        p_business_id: input.businessId,
      },
    );

    if (error) {
      trackError(error, {
        component: "BusinessDirectMessagingService",
        action: "createOrGetThread",
      });
      throw error;
    }

    const parsed = uuidSchema.safeParse(data);
    if (!parsed.success) {
      throw new Error("Invalid Business Direct Messaging thread response");
    }
    return parsed.data;
  }

  async listConversationPreviews(
    query: ConversationInboxQuery<BusinessDirectThreadCursor>,
  ): Promise<CursorPage<BusinessDirectThreadPreview, BusinessDirectThreadCursor>> {
    requireUuid(query.profileId, "Profile ID");

    const limit = normalizeMessagingPageLimit(query.limit, 30);
    const search = query.search?.trim() || null;
    if (search && search.length > 100) {
      throw new Error("Business Direct Messaging search exceeds 100 characters");
    }
    if (query.cursor) {
      requireUuid(query.cursor.id, "thread cursor ID");
      requireTimestamp(query.cursor.lastMessageAt, "thread cursor timestamp");
    }

    const { data, error } = await supabase.rpc(
      "list_business_direct_thread_previews",
      {
        p_profile_id: query.profileId,
        p_limit: limit + 1,
        p_cursor_last_message_at: query.cursor?.lastMessageAt ?? null,
        p_cursor_id: query.cursor?.id ?? null,
        p_search: search,
      },
    );

    if (error) {
      trackError(error, {
        component: "BusinessDirectMessagingService",
        action: "listConversationPreviews",
      });
      throw error;
    }

    // Payload nulo nao e caixa vazia: RPC setof legitimo devolve [];
    // null e resposta invalida e sobe como erro (onda 291B).
    const parsed = z.array(threadPreviewSchema).safeParse(data);
    if (
      !parsed.success ||
      parsed.data.some((row) => !previewBelongsToProfile(row, query.profileId))
    ) {
      if (!parsed.success) {
        trackError(parsed.error, {
          component: "BusinessDirectMessagingService",
          action: "validateConversationPreviews",
        });
      }
      throw new Error("Invalid Business Direct Messaging inbox response");
    }

    const hasNextPage = parsed.data.length > limit;
    const rows = hasNextPage ? parsed.data.slice(0, limit) : parsed.data;
    const items = rows.map(toPreview);
    const lastItem = items.at(-1);

    return {
      items,
      nextCursor:
        hasNextPage && lastItem
          ? { lastMessageAt: lastItem.last_message_at, id: lastItem.id }
          : null,
    };
  }

  async listMessagePage(
    query: MessagePageQuery<BusinessDirectMessageCursor>,
  ): Promise<CursorPage<BusinessDirectMessage, BusinessDirectMessageCursor>> {
    requireUuid(query.profileId, "Profile ID");
    requireUuid(query.threadId, "thread ID");

    const limit = normalizeMessagingPageLimit(query.limit, 50);
    if (query.cursor) {
      requireUuid(query.cursor.id, "message cursor ID");
      requireTimestamp(query.cursor.createdAt, "message cursor timestamp");
    }

    const { data, error } = await supabase.rpc(
      "list_business_direct_messages",
      {
        p_profile_id: query.profileId,
        p_thread_id: query.threadId,
        p_limit: limit + 1,
        p_cursor_created_at: query.cursor?.createdAt ?? null,
        p_cursor_id: query.cursor?.id ?? null,
      },
    );

    if (error) {
      trackError(error, {
        component: "BusinessDirectMessagingService",
        action: "listMessagePage",
      });
      throw error;
    }

    const parsed = z.array(messageSchema).safeParse(data);
    if (
      !parsed.success ||
      parsed.data.some((row) => !sameUuid(row.thread_id!, query.threadId))
    ) {
      if (!parsed.success) {
        trackError(parsed.error, {
          component: "BusinessDirectMessagingService",
          action: "validateMessagePage",
        });
      }
      throw new Error("Invalid Business Direct Messaging message response");
    }

    const hasNextPage = parsed.data.length > limit;
    const newestFirst = (
      hasNextPage ? parsed.data.slice(0, limit) : parsed.data
    ).map(toMessage);
    const oldestItem = newestFirst.at(-1);

    return {
      items: [...newestFirst].reverse(),
      nextCursor:
        hasNextPage && oldestItem
          ? { createdAt: oldestItem.created_at, id: oldestItem.id }
          : null,
    };
  }

  async sendMessage(
    input: SendBusinessDirectMessageInput,
  ): Promise<BusinessDirectMessage> {
    requireUuid(input.profileId, "Profile ID");
    requireUuid(input.threadId, "thread ID");

    const body = input.body.trim();
    if (!body || body.length > 4000) {
      throw new Error("Invalid Business Direct Messaging message body");
    }

    const { data, error } = await supabase.rpc(
      "send_business_direct_message",
      {
        p_profile_id: input.profileId,
        p_thread_id: input.threadId,
        p_body: body,
      },
    );

    if (error) {
      trackError(error, {
        component: "BusinessDirectMessagingService",
        action: "sendMessage",
        metadata: { threadId: input.threadId },
      });
      throw error;
    }

    const parsed = z.array(messageSchema).safeParse(data);
    const sentRow =
      parsed.success && parsed.data.length === 1 ? parsed.data[0] : undefined;
    const message =
      sentRow &&
      sameUuid(sentRow.thread_id!, input.threadId) &&
      sameUuid(sentRow.sender_profile_id!, input.profileId)
        ? toMessage(sentRow)
        : null;
    if (!message) {
      if (!parsed.success) {
        trackError(parsed.error, {
          component: "BusinessDirectMessagingService",
          action: "validateSentMessage",
        });
      }
      throw new Error("Invalid Business Direct Messaging send response");
    }
    return message;
  }

  async markThreadRead(profileId: string, threadId: string): Promise<void> {
    requireUuid(profileId, "Profile ID");
    requireUuid(threadId, "thread ID");

    const { error } = await supabase.rpc("mark_business_direct_thread_read", {
      p_profile_id: profileId,
      p_thread_id: threadId,
    });
    if (error) throw error;
  }

  async setThreadBlocked(
    profileId: string,
    threadId: string,
    blocked: boolean,
    reason = "user_blocked",
  ): Promise<void> {
    requireUuid(profileId, "Profile ID");
    requireUuid(threadId, "thread ID");

    const { error } = await supabase.rpc(
      "set_business_direct_thread_blocked",
      {
        p_profile_id: profileId,
        p_thread_id: threadId,
        p_blocked: blocked,
        p_reason: blocked ? reason : null,
      },
    );
    if (error) throw error;
  }

  async reportThread(input: {
    profileId: string;
    threadId: string;
    messageId?: string;
    reason: BusinessDirectReportReason;
    description?: string;
  }): Promise<string> {
    requireUuid(input.profileId, "Profile ID");
    requireUuid(input.threadId, "thread ID");
    if (input.messageId) requireUuid(input.messageId, "message ID");
    if (input.description && input.description.length > 1000) {
      throw new Error("Business Direct Messaging report exceeds 1000 characters");
    }

    const { data, error } = await supabase.rpc(
      "report_business_direct_thread",
      {
        p_profile_id: input.profileId,
        p_thread_id: input.threadId,
        p_message_id: input.messageId ?? null,
        p_reason: input.reason,
        p_description: input.description?.trim() || null,
      },
    );
    if (error) throw error;

    const parsed = uuidSchema.safeParse(data);
    if (!parsed.success) {
      throw new Error("Invalid Business Direct Messaging report response");
    }
    return parsed.data;
  }

  subscribeToThread(
    threadId: string,
    callback: (message: BusinessDirectMessage) => void,
  ): RealtimeSubscription {
    requireUuid(threadId, "thread ID");

    return realtimeService.subscribeToBusinessDirectMessages(
      threadId,
      (row) => {
        const parsed = messageSchema.safeParse(row);
        if (parsed.success && sameUuid(parsed.data.thread_id!, threadId)) {
          callback(toMessage(parsed.data));
        }
      },
    );
  }
}

export const businessDirectMessagingService =
  new BusinessDirectMessagingService();
