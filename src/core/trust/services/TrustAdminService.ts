import { supabase, type Database } from "@/integrations/supabase";
import type {
  TrustAdminAction,
  TrustAdminActionType,
  TrustContextType,
  TrustEvent,
  TrustEventStatus,
} from "../domain";

type TrustEventRow = Database["public"]["Tables"]["trust_events"]["Row"];
type TrustAdminActionRow =
  Database["public"]["Tables"]["trust_admin_actions"]["Row"];

export interface TrustAdminCursor {
  createdAt: string;
  id: string;
}

export interface ApplyTrustAdminActionCommand {
  eventIds: string[];
  actionType: TrustAdminActionType;
  reason: string;
  notes?: string | null;
  durationDays?: number | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function mapTrustEvent(row: TrustEventRow): TrustEvent {
  return {
    ...row,
    evidence: asRecord(row.evidence),
  };
}

// As RPCs de comando devolvem a contagem de eventos afetados e o
// servidor levanta se algum id nao existir — o ack so e sucesso se
// conferir exatamente com os ids distintos comandados. Ack null,
// parcial, fracionado ou maior que o comandado e falha, nunca
// sucesso silencioso (a fila exibia toast de sucesso e limpava a
// selecao em lote sem conferir a contagem).
function normalizeEventIds(eventIds: string[]): string[] {
  const distinct = [
    ...new Set(
      eventIds
        .map((id) => id?.trim())
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (distinct.length === 0) {
    throw new Error("Nenhum evento de confianca informado para a acao administrativa");
  }
  return distinct;
}

function assertTrustAdminAck(
  data: unknown,
  expectedCount: number,
  operation: string,
): number {
  if (
    typeof data !== "number" ||
    !Number.isSafeInteger(data) ||
    data !== expectedCount
  ) {
    throw new Error(
      `Confirmacao invalida de ${operation}: esperado ${expectedCount} evento(s) afetado(s)`,
    );
  }
  return data;
}

function mapTrustAdminAction(row: TrustAdminActionRow): TrustAdminAction {
  return {
    ...row,
    action_type: row.action_type as TrustAdminActionType,
    metadata: asRecord(row.metadata),
  };
}

export class TrustAdminService {
  static async listEvents(
    input: {
      limit?: number;
      cursor?: TrustAdminCursor | null;
      contextType?: TrustContextType | null;
      status?: TrustEventStatus | null;
    } = {},
  ): Promise<TrustEvent[]> {
    const { data, error } = await supabase.rpc("list_trust_events_admin", {
      p_limit: input.limit ?? 50,
      p_before_created_at: input.cursor?.createdAt ?? null,
      p_before_id: input.cursor?.id ?? null,
      p_context_type: input.contextType ?? null,
      p_status: input.status ?? null,
    });

    if (error) throw error;
    return (data ?? []).map(mapTrustEvent);
  }

  static async reviewEvents(input: {
    eventIds: string[];
    status: TrustEventStatus;
    resolutionNotes?: string | null;
  }): Promise<number> {
    const eventIds = normalizeEventIds(input.eventIds);
    const { data, error } = await supabase.rpc("review_trust_events_admin", {
      p_event_ids: eventIds,
      p_status: input.status,
      p_resolution_notes: input.resolutionNotes?.trim() || null,
    });

    if (error) throw error;
    return assertTrustAdminAck(data, eventIds.length, "revisao de eventos");
  }

  static async applyAction(
    input: ApplyTrustAdminActionCommand,
  ): Promise<number> {
    const eventIds = normalizeEventIds(input.eventIds);
    const { data, error } = await supabase.rpc("apply_trust_admin_actions", {
      p_event_ids: eventIds,
      p_action_type: input.actionType,
      p_reason: input.reason.trim(),
      p_notes: input.notes?.trim() || null,
      p_duration_days: input.durationDays ?? null,
    });

    if (error) throw error;
    return assertTrustAdminAck(data, eventIds.length, "acao administrativa");
  }

  static async listActions(
    input: {
      limit?: number;
      cursor?: TrustAdminCursor | null;
    } = {},
  ): Promise<TrustAdminAction[]> {
    const { data, error } = await supabase.rpc(
      "list_trust_admin_actions_admin",
      {
        p_limit: input.limit ?? 50,
        p_before_created_at: input.cursor?.createdAt ?? null,
        p_before_id: input.cursor?.id ?? null,
      },
    );

    if (error) throw error;
    return (data ?? []).map(mapTrustAdminAction);
  }
}
