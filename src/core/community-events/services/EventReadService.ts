import { applyTerritoryFilter } from "@/core/location";
import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { buildSafeOrILikeFilter } from "@/shared/utils/sqlSanitization";
import {
  mapEventRow,
  type EventRowWithLegacyCity,
} from "@/core/community-events/mappers";
import { EVENT_PAGE_SIZE } from "@/core/community-events/config/eventReadConfig";
import {
  PUBLIC_ACTIVE_EVENT_STATUSES,
  buildActiveEventFreshnessClauses,
  isEventCurrentOrFuture,
  isPublicActiveEventStatus,
} from "@/core/community-events/eventFreshness";
import type {
  EventBoundsOptions,
  EventFilters,
  EventPageInput,
  EventPageOutput,
  EventSortBy,
  PublicEvent,
  PublicEventStatus,
} from "@/core/community-events/types";
import { isValidUUID } from "@/shared/utils/validation";

type ErrorLike = { message?: string | null } | null;

type EventQueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
  count?: number | null;
};

type EventSingleQueryPayload<TRow> = {
  data: TRow | null;
  error: ErrorLike;
};

type EventQuery<TRow> = PromiseLike<EventQueryPayload<TRow>> & {
  eq(column: string, value: unknown): EventQuery<TRow>;
  gte(column: string, value: unknown): EventQuery<TRow>;
  in(column: string, values: readonly unknown[]): EventQuery<TRow>;
  limit(value: number): EventQuery<TRow>;
  lte(column: string, value: unknown): EventQuery<TRow>;
  maybeSingle(): Promise<EventSingleQueryPayload<TRow>>;
  not(column: string, operator: string, value: unknown): EventQuery<TRow>;
  or(filter: string): EventQuery<TRow>;
  order(column: string, options?: { ascending?: boolean }): EventQuery<TRow>;
  range(from: number, to: number): EventQuery<TRow>;
  select(columns?: string, options?: { count?: "exact"; head?: boolean }): EventQuery<TRow>;
};

type EventDbClient = {
  from<TRow>(table: string): EventQuery<TRow>;
};

const eventsDb = supabase as unknown as EventDbClient;
const DEFAULT_BOUNDS_STATUSES: readonly PublicEventStatus[] = ["upcoming", "ongoing"];

const EVENT_SORT_COLUMNS: readonly EventSortBy[] = ["date", "created_at", "current_participants"];

/** Limite/contagem vindos de runtime não entram crus na query nem na paginação. */
export function clampEventLimit(limit: unknown, fallback: number, max = 200): number {
  const value = typeof limit === "number" && Number.isFinite(limit) ? Math.floor(limit) : fallback;
  return Math.min(Math.max(value, 1), max);
}

export function sanitizeEventCount(count: unknown): number {
  return typeof count === "number" && Number.isFinite(count) && count > 0
    ? Math.floor(count)
    : 0;
}

/**
 * Resposta sem linhas/count não é vazio/zero (onda 300B, resíduo
 * 287B/288B): PostgREST sem erro devolve `data: []` e count exato
 * inteiro; `data: null` ou count ausente/inválido é resposta
 * quebrada — lança, nunca vira "nenhum evento"/"total 0" falso.
 */
export function assertEventRows<TRow>(data: TRow[] | null): TRow[] {
  if (!Array.isArray(data)) {
    throw new Error("Resposta de eventos sem linhas.");
  }
  return data;
}

export function assertExactEventCount(count: unknown): number {
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
    throw new Error("Resposta de eventos sem contagem exata.");
  }
  return count;
}

export function resolveEventSort(input: EventPageInput): { sortBy: EventSortBy; ascending: boolean } {
  return {
    sortBy: EVENT_SORT_COLUMNS.includes(input.sortBy as EventSortBy)
      ? (input.sortBy as EventSortBy)
      : "date",
    ascending: input.sortOrder !== "desc",
  };
}

function isUuid(value: string): boolean {
  return isValidUUID(value);
}

function resolveActiveStatuses(
  filters: EventFilters,
): readonly PublicEventStatus[] | null {
  if (filters.status) {
    return isPublicActiveEventStatus(filters.status) ? [filters.status] : null;
  }

  if (filters.statuses?.length) {
    return filters.statuses.every(isPublicActiveEventStatus)
      ? [...new Set(filters.statuses)]
      : null;
  }

  return filters.upcoming ? PUBLIC_ACTIVE_EVENT_STATUSES : null;
}

function applyActiveStatusFreshness<TRow>(
  query: EventQuery<TRow>,
  statuses: readonly PublicEventStatus[],
  now = new Date(),
): EventQuery<TRow> {
  // Janela temporal vem do SSOT (eventFreshness): o rótulo persistido pode
  // estar atrasado, então "upcoming" já iniciado continua na lista.
  const clauses = buildActiveEventFreshnessClauses(statuses, now);
  return clauses.length > 0 ? query.or(clauses.join(",")) : query;
}

function applyFilters<TRow>(
  query: EventQuery<TRow>,
  filters: EventFilters = {},
): EventQuery<TRow> {
  let scopedQuery = query;

  if (filters.category) {
    scopedQuery = scopedQuery.eq("category", filters.category);
  }
  if (filters.status) {
    scopedQuery = scopedQuery.eq("status", filters.status);
  }
  if (filters.statuses?.length) {
    scopedQuery = scopedQuery.in("status", [...filters.statuses]);
  }
  if (filters.upcoming && !filters.status && !filters.statuses?.length) {
    scopedQuery = scopedQuery.in("status", [...PUBLIC_ACTIVE_EVENT_STATUSES]);
  }

  const activeStatuses = resolveActiveStatuses(filters);
  if (activeStatuses) {
    scopedQuery = applyActiveStatusFreshness(scopedQuery, activeStatuses);
  }

  if (filters.territoryFilter) {
    scopedQuery = applyTerritoryFilter(
      scopedQuery,
      filters.territoryFilter,
    );
  }

  return scopedQuery;
}

export class EventReadService {
  async getEventByIdStrict(id: string): Promise<PublicEvent | null> {
    if (!isUuid(id)) return null;

    const { data, error } = await eventsDb
      .from<EventRowWithLegacyCity>("events")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    return data ? mapEventRow(data) : null;
  }

  async getEventById(id: string): Promise<PublicEvent | null> {
    try {
      return await this.getEventByIdStrict(id);
    } catch (error) {
      logger.error("EventReadService.getEventById", error);
      return null;
    }
  }

  async getPublicEventByIdStrict(id: string): Promise<PublicEvent | null> {
    const event = await this.getEventByIdStrict(id);
    return event && isEventCurrentOrFuture(event) ? event : null;
  }

  async getPublicEventById(id: string): Promise<PublicEvent | null> {
    const event = await this.getEventById(id);
    return event && isEventCurrentOrFuture(event) ? event : null;
  }

  async getEventsStrict(filters: EventFilters = {}): Promise<PublicEvent[]> {
    let query = eventsDb
      .from<EventRowWithLegacyCity>("events")
      .select("*")
      .order("date", { ascending: true });

    query = applyFilters(query, filters);

    const { data, error } = await query;
    if (error) throw error;
    return assertEventRows(data).map(mapEventRow);
  }

  async getEvents(filters: EventFilters = {}): Promise<PublicEvent[]> {
    try {
      return await this.getEventsStrict(filters);
    } catch (error) {
      logger.error("EventReadService.getEvents", error);
      throw error;
    }
  }

  /**
   * Página de eventos (SSOT erro != vazio, onda 287B): falha de leitura
   * PROPAGA — nunca vira página vazia/total 0, que o consumidor leria como
   * "nenhum evento". Página vazia só quando a consulta responde vazia.
   * Consumidores tratam a falha: prévia da comunidade mostra alerta+retry;
   * busca federada isola o bucket de eventos sem derrubar os demais.
   */
  async getEventsPage(input: EventPageInput = {}): Promise<EventPageOutput> {
    const page =
      typeof input.page === "number" && Number.isFinite(input.page)
        ? Math.max(0, Math.floor(input.page))
        : 0;
    const pageSize = clampEventLimit(
      input.pageSize,
      EVENT_PAGE_SIZE.DEFAULT,
      EVENT_PAGE_SIZE.MAX,
    );
    const from = page * pageSize;
    const to = from + pageSize - 1;

    // Busca presente mas impesquisável ("%%%") falha fechado sem
    // consultar: antes sanitizava para "" e a query rodava sem filtro
    // de texto, listando todos os eventos como se tivessem casado.
    // O filtro é o SSOT buildSafeOrILikeFilter (acento-insensível),
    // mesmo dos outros buckets da busca federada.
    const searchFilter = input.search?.trim()
      ? buildSafeOrILikeFilter(
          ["title", "description", "location"],
          input.search,
        )
      : null;
    if (input.search?.trim() && !searchFilter) {
      return { items: [], totalCount: 0, hasMore: false, nextPage: null };
    }

    try {
      let query = eventsDb
        .from<EventRowWithLegacyCity>("events")
        .select("*", { count: "exact" });

      query = applyFilters(query, input);

      if (searchFilter) {
        query = query.or(searchFilter);
      }

      const { sortBy, ascending } = resolveEventSort(input);
      query = query.order(sortBy, { ascending }).range(from, to);

      const { data, count, error } = await query;
      if (error) throw error;

      const items = assertEventRows(data).map(mapEventRow);
      const totalCount = assertExactEventCount(count);
      const hasMore = from + items.length < totalCount;

      return {
        items,
        totalCount,
        hasMore,
        nextPage: hasMore ? page + 1 : null,
      };
    } catch (error) {
      // Erro != vazio (onda 304B): página vazia aqui fazia o bucket
      // events da busca federada afirmar "nenhum resultado" em falha
      // real, sem o failedBuckets sinalizar. Quem chama decide a
      // degradação (provider federado ou react-query).
      logger.error("EventReadService.getEventsPage", error);
      throw error;
    }
  }

  async getByBounds(
    bounds: [number, number, number, number],
    options: EventBoundsOptions = {},
  ): Promise<PublicEvent[]> {
    const [west, south, east, north] = bounds;
    const { limit = 200, statuses = DEFAULT_BOUNDS_STATUSES, territoryFilter } = options;
    const effectiveStatuses = statuses.length > 0 ? statuses : DEFAULT_BOUNDS_STATUSES;

    let query = eventsDb
      .from<EventRowWithLegacyCity>("events")
      .select("*")
      .not("latitude", "is", null)
      .not("longitude", "is", null)
      .gte("latitude", south)
      .lte("latitude", north)
      .gte("longitude", west)
      .lte("longitude", east);

    query = applyFilters(query, {
      statuses: effectiveStatuses,
      territoryFilter,
    })
      .order("date", { ascending: true })
      .limit(clampEventLimit(limit, 200));

    const { data, error } = await query;
    if (error) throw error;
    return assertEventRows(data).map(mapEventRow);
  }

  async getEventsByOrganizerProfile(profileId: string, limit = 20): Promise<PublicEvent[]> {
    const { data, error } = await eventsDb
      .from<EventRowWithLegacyCity>("events")
      .select("*")
      .eq("organizer_profile_id", profileId)
      .order("created_at", { ascending: false })
      .limit(clampEventLimit(limit, 20));

    if (error) throw error;
    return assertEventRows(data).map(mapEventRow);
  }

  /**
   * SSOT erro != vazio (onda 288B, resíduo 287B): getEvents/getByBounds/
   * getEventsByOrganizerProfile/getRecentEvents e os counts propagam
   * falha de leitura — nunca []/0 ("nenhum evento"/"total zero" falsos).
   * Vazio/zero só quando a consulta responde vazia. Consumidores tratam:
   * calendário/dashboard/relacionados mostram alerta + retry com stale
   * preservado; getByBounds/recentes/counts não têm consumidor UI hoje,
   * mas a fachada não mascara a falha.
   */
  async getTotalEventsCount(): Promise<number> {
    const { count, error } = await eventsDb
      .from<EventRowWithLegacyCity>("events")
      .select("*", { count: "exact", head: true });

    if (error) throw error;
    return assertExactEventCount(count);
  }

  async getRecentEvents(limit = 10): Promise<PublicEvent[]> {
    const { data, error } = await eventsDb
      .from<EventRowWithLegacyCity>("events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(clampEventLimit(limit, 20));

    if (error) throw error;
    return assertEventRows(data).map(mapEventRow);
  }

  async getEventsCreatedInPeriod(startDate: Date, endDate: Date): Promise<number> {
    const { count, error } = await eventsDb
      .from<EventRowWithLegacyCity>("events")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startDate.toISOString())
      .lte("created_at", endDate.toISOString());

    if (error) throw error;
    return assertExactEventCount(count);
  }
}

export const eventsReadService = new EventReadService();
