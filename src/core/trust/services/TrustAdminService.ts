import { supabase, type Database } from "@/integrations/supabase";
import {
  TRUST_ACTOR_ROLES,
  TRUST_ADMIN_ACTION_TYPES,
  TRUST_CONTEXT_TYPES,
  TRUST_EVENT_STATUSES,
  TRUST_EVENT_TYPES,
  TRUST_VISIBILITIES,
  type TrustAdminAction,
  type TrustAdminActionType,
  type TrustContextType,
  type TrustEvent,
  type TrustEventStatus,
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

// Teto da RPC de listagem (list_trust_events_admin /
// list_trust_admin_actions_admin): pedir acima disso truncaria em
// silêncio e a paginação por cursor afirmaria fim de fila falso.
const MAX_LIST_LIMIT = 200;
const DEFAULT_LIST_LIMIT = 50;

const SEVERITIES = new Set(["low", "medium", "high", "critical"]);

function invalidList(message: string): Error {
  return new Error(`Lista de moderacao invalida: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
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

function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined) return DEFAULT_LIST_LIMIT;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
    throw invalidList(`limit fora de 1..${MAX_LIST_LIMIT}`);
  }
  return limit;
}

function normalizeCursor(
  cursor: TrustAdminCursor | null | undefined,
): TrustAdminCursor | null {
  if (cursor === null || cursor === undefined) return null;
  const createdAt = typeof cursor.createdAt === "string" ? cursor.createdAt.trim() : "";
  const id = typeof cursor.id === "string" ? cursor.id.trim() : "";
  if (!createdAt || Number.isNaN(Date.parse(createdAt)) || !id) {
    throw invalidList("cursor de paginacao malformado");
  }
  return { createdAt, id };
}

function requireKnown<T extends string>(
  value: T | null | undefined,
  known: Record<string, T>,
  field: string,
): T | null {
  if (value === null || value === undefined) return null;
  if (!Object.values(known).includes(value)) {
    throw invalidList(`${field} desconhecido`);
  }
  return value;
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value === value.trim();
}

function isValidDateString(value: unknown): value is string {
  return isNonBlankString(value) && !Number.isNaN(Date.parse(value));
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

function isNullableDateString(value: unknown): boolean {
  return value === null || isValidDateString(value);
}

function isJsonRecordOrNull(value: unknown): boolean {
  return value === null || isRecord(value);
}

/**
 * Onda 308A: o ack de leitura das filas de confianca/auditoria nao era
 * conferido — payload `null` virava `[]` ("nenhum evento"/"nenhuma acao",
 * fila limpa inventada), linha de outro status/contexto que o comandado
 * entrava no filtro errado e duplicado/fora de ordem gerava cursor que
 * pula ou repete denuncia na paginacao. Qualquer desvio lanca: erro
 * visivel, nunca vazio. Vazio so quando a RPC devolve `[]` provado.
 */
function assertListPage(
  data: unknown,
  limit: number,
  cursor: TrustAdminCursor | null,
): Record<string, unknown>[] {
  if (!Array.isArray(data)) {
    throw invalidList("resposta nao e uma lista");
  }
  if (data.length > limit) {
    throw invalidList("pagina maior que o limit comandado");
  }

  const seen = new Set<string>();
  let previous: { createdAt: string; id: string } | null = cursor;

  for (const row of data) {
    if (!isRecord(row)) throw invalidList("linha nao e um objeto");
    if (!isNonBlankString(row.id)) throw invalidList("linha sem id");
    if (!isValidDateString(row.created_at)) {
      throw invalidList("linha sem created_at valido");
    }
    if (seen.has(row.id)) throw invalidList("linha duplicada");
    seen.add(row.id);

    // Ordem keyset estritamente decrescente (created_at, id), e toda
    // linha depois do cursor comandado.
    if (previous) {
      const rowTime = Date.parse(row.created_at);
      const prevTime = Date.parse(previous.createdAt);
      if (rowTime > prevTime || (rowTime === prevTime && row.id >= previous.id)) {
        throw invalidList("linha fora da ordem/cursor comandado");
      }
    }
    previous = { createdAt: row.created_at, id: row.id };
  }

  return data as Record<string, unknown>[];
}

function assertTrustEventRow(
  row: Record<string, unknown>,
  commanded: { contextType: TrustContextType | null; status: TrustEventStatus | null },
): void {
  if (
    !isNonBlankString(row.subject_profile_id) ||
    !isNonBlankString(row.context_id) ||
    !isNonBlankString(row.reason_code) ||
    !isValidDateString(row.updated_at) ||
    !isNullableString(row.actor_profile_id) ||
    !isNullableString(row.description) ||
    !isNullableString(row.reviewed_by_profile_id) ||
    !isNullableString(row.resolution_notes) ||
    !isNullableDateString(row.reviewed_at) ||
    !isJsonRecordOrNull(row.evidence) ||
    !(row.rating === null || (typeof row.rating === "number" && Number.isFinite(row.rating))) ||
    !Object.values(TRUST_ACTOR_ROLES).includes(row.actor_role as never) ||
    !Object.values(TRUST_ACTOR_ROLES).includes(row.subject_role as never) ||
    !Object.values(TRUST_CONTEXT_TYPES).includes(row.context_type as never) ||
    !Object.values(TRUST_EVENT_TYPES).includes(row.event_type as never) ||
    !Object.values(TRUST_VISIBILITIES).includes(row.visibility as never) ||
    !Object.values(TRUST_EVENT_STATUSES).includes(row.status as never) ||
    !SEVERITIES.has(row.severity as string)
  ) {
    throw invalidList("evento de confianca malformado");
  }
  if (commanded.contextType && row.context_type !== commanded.contextType) {
    throw invalidList("evento de outro contexto que o comandado");
  }
  if (commanded.status && row.status !== commanded.status) {
    throw invalidList("evento de outro status que o comandado");
  }
}

function assertTrustAdminActionRow(row: Record<string, unknown>): void {
  if (
    !isNonBlankString(row.subject_profile_id) ||
    !isNonBlankString(row.applied_by_profile_id) ||
    !isNonBlankString(row.reason) ||
    !isValidDateString(row.starts_at) ||
    !isNullableString(row.trust_event_id) ||
    !isNullableString(row.notes) ||
    !isNullableDateString(row.ends_at) ||
    !isJsonRecordOrNull(row.metadata) ||
    !Object.values(TRUST_ACTOR_ROLES).includes(row.subject_role as never) ||
    !Object.values(TRUST_ADMIN_ACTION_TYPES).includes(row.action_type as never)
  ) {
    throw invalidList("acao administrativa malformada");
  }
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
    const limit = normalizeLimit(input.limit);
    const cursor = normalizeCursor(input.cursor);
    const contextType = requireKnown(input.contextType, TRUST_CONTEXT_TYPES, "contextType");
    const status = requireKnown(input.status, TRUST_EVENT_STATUSES, "status");

    const { data, error } = await supabase.rpc("list_trust_events_admin", {
      p_limit: limit,
      p_before_created_at: cursor?.createdAt ?? null,
      p_before_id: cursor?.id ?? null,
      p_context_type: contextType,
      p_status: status,
    });

    if (error) throw error;
    const rows = assertListPage(data, limit, cursor);
    for (const row of rows) assertTrustEventRow(row, { contextType, status });
    return rows.map((row) => mapTrustEvent(row as unknown as TrustEventRow));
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
    const limit = normalizeLimit(input.limit);
    const cursor = normalizeCursor(input.cursor);

    const { data, error } = await supabase.rpc(
      "list_trust_admin_actions_admin",
      {
        p_limit: limit,
        p_before_created_at: cursor?.createdAt ?? null,
        p_before_id: cursor?.id ?? null,
      },
    );

    if (error) throw error;
    const rows = assertListPage(data, limit, cursor);
    for (const row of rows) assertTrustAdminActionRow(row);
    return rows.map((row) =>
      mapTrustAdminAction(row as unknown as TrustAdminActionRow),
    );
  }
}
