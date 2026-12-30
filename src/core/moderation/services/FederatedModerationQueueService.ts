import { z } from "zod/v3";
import { uuidSchema } from "@/shared/validation/uuidSchema";

import { supabase } from "@/integrations/supabase";

export const FEDERATED_MODERATION_DOMAINS = [
  "community_content",
  "classified",
  "vaga",
  "review",
  "ride",
  "group_message",
  "community_direct",
  "community_alert",
  "community_issue",
  "business_profile",
] as const;

export const FEDERATED_MODERATION_STATES = [
  "open",
  "resolved",
  "dismissed",
] as const;

export type FederatedModerationDomain =
  (typeof FEDERATED_MODERATION_DOMAINS)[number];
export type FederatedModerationState =
  (typeof FEDERATED_MODERATION_STATES)[number];

export interface FederatedModerationCursor {
  createdAt: string;
  domain: FederatedModerationDomain;
  reportId: string;
}

export interface FederatedModerationItem {
  domain: FederatedModerationDomain;
  reportId: string;
  targetType: string;
  targetId: string;
  reasonCode: string;
  queueState: FederatedModerationState;
  sourceStatus: string;
  createdAt: string;
  reportCount: number;
}

export interface FederatedModerationPage {
  items: FederatedModerationItem[];
  nextCursor: FederatedModerationCursor | null;
}

const rowSchema = z.object({
  domain: z.enum(FEDERATED_MODERATION_DOMAINS),
  report_id: uuidSchema(),
  target_type: z.string().trim().min(1).max(80),
  target_id: uuidSchema(),
  reason_code: z.string().trim().min(1).max(120),
  queue_state: z.enum(FEDERATED_MODERATION_STATES),
  source_status: z.string().trim().min(1).max(80),
  created_at: z.string().datetime({ offset: true }),
  report_count: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

const cursorSchema = z.object({
  createdAt: z.string().datetime({ offset: true }),
  domain: z.enum(FEDERATED_MODERATION_DOMAINS),
  reportId: uuidSchema(),
});

type QueueTuple = readonly [number, string, string];

function rowTuple(row: z.infer<typeof rowSchema>): QueueTuple {
  return [Date.parse(row.created_at), row.domain, row.report_id];
}

function compareTuple(a: QueueTuple, b: QueueTuple): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
  if (a[2] !== b[2]) return a[2] < b[2] ? -1 : 1;
  return 0;
}

function mapRow(row: z.infer<typeof rowSchema>): FederatedModerationItem {
  return {
    domain: row.domain,
    reportId: row.report_id,
    targetType: row.target_type,
    targetId: row.target_id,
    reasonCode: row.reason_code,
    queueState: row.queue_state,
    sourceStatus: row.source_status,
    createdAt: row.created_at,
    reportCount: row.report_count,
  };
}

class FederatedModerationQueueServiceClass {
  async listPage(input: {
    state?: FederatedModerationState;
    domain?: FederatedModerationDomain;
    cursor?: FederatedModerationCursor | null;
    limit?: number;
  } = {}): Promise<FederatedModerationPage> {
    const state = z
      .enum(FEDERATED_MODERATION_STATES)
      .parse(input.state ?? "open");
    const domain =
      input.domain === undefined
        ? undefined
        : z.enum(FEDERATED_MODERATION_DOMAINS).parse(input.domain);
    if (input.limit !== undefined && !Number.isFinite(input.limit)) {
      throw new Error("invalid_federated_moderation_limit");
    }
    const limit = Math.min(Math.max(Math.trunc(input.limit ?? 30), 1), 50);
    const cursor = input.cursor ? cursorSchema.parse(input.cursor) : null;
    if (cursor && domain && cursor.domain !== domain) {
      throw new Error("federated_moderation_cursor_domain_mismatch");
    }

    const { data, error } = await supabase.rpc(
      "list_federated_moderation_queue",
      {
        p_queue_state: state,
        p_domain: domain,
        p_before_created_at: cursor?.createdAt,
        p_before_domain: cursor?.domain,
        p_before_report_id: cursor?.reportId,
        p_limit: limit + 1,
      },
    );

    if (error) throw error;

    // Ack conferido: payload nulo/ausente nao e fila vazia provada, e a
    // pagina tem de ecoar o filtro comandado, caber no limit+1 pedido e
    // vir na ordem keyset estrita da RPC; qualquer desvio e erro visivel,
    // nunca triagem limpa nem cursor que pula/repete denuncias.
    const parsedRows = z.array(rowSchema).parse(data);
    if (parsedRows.length > limit + 1) {
      throw new Error("federated_moderation_page_overflow");
    }
    const seen = new Set<string>();
    let previous: QueueTuple | null = cursor
      ? [Date.parse(cursor.createdAt), cursor.domain, cursor.reportId]
      : null;
    for (const row of parsedRows) {
      if (row.queue_state !== state) {
        throw new Error("federated_moderation_state_mismatch");
      }
      if (domain && row.domain !== domain) {
        throw new Error("federated_moderation_domain_mismatch");
      }
      const key = `${row.domain}:${row.report_id}`;
      if (seen.has(key)) {
        throw new Error("federated_moderation_duplicate_item");
      }
      seen.add(key);
      const tuple = rowTuple(row);
      if (previous && compareTuple(tuple, previous) >= 0) {
        throw new Error("federated_moderation_order_mismatch");
      }
      previous = tuple;
    }
    const hasNextPage = parsedRows.length > limit;
    const visibleRows = hasNextPage ? parsedRows.slice(0, limit) : parsedRows;
    const items = visibleRows.map(mapRow);
    const lastItem = items.at(-1);

    return {
      items,
      nextCursor:
        hasNextPage && lastItem
          ? {
              createdAt: lastItem.createdAt,
              domain: lastItem.domain,
              reportId: lastItem.reportId,
            }
          : null,
    };
  }
}

export const federatedModerationQueueService =
  new FederatedModerationQueueServiceClass();
