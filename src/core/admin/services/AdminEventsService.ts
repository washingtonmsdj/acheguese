import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { buildSafeILikePattern } from "@/shared/utils/sqlSanitization";
import { eventMutationService } from "@/core/community-events";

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
  update(values: Record<string, unknown>): TableClient<TRow>;
  delete(): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  order(column: string, options?: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
  ilike(column: string, pattern: string): TableClient<TRow>;
  maybeSingle(): Promise<SingleQueryPayload<TRow>>;
  single(): Promise<SingleQueryPayload<TRow>>;
};

type AdminEventsDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
  rpc<T>(fn: string, params?: Record<string, unknown>): Promise<{
    data: T | null;
    error: ErrorLike;
  }>;
};

const adminEventsDb = supabase as unknown as AdminEventsDbClient;

const AGGREGATE_PAGE_SIZE = 1000;

// Onda 19: pagina com `.range()` ate esgotar o conjunto — sem o
// teto silencioso de 1000 linhas de uma consulta unica do
// PostgREST. Erro em qualquer pagina devolve null e o metodo
// preserva sua postura (lancar) — nada de numero/lista parcial
// disfarcado de completo.
async function fetchAllEventRows<TRow>(
  buildQuery: () => TableClient<TRow>,
): Promise<TRow[] | null> {
  const rows: TRow[] = [];
  let from = 0;

  for (;;) {
    const { data, error } = await buildQuery().range(
      from,
      from + AGGREGATE_PAGE_SIZE - 1,
    );
    if (error) return null;

    const page = data ?? [];
    rows.push(...page);
    if (page.length < AGGREGATE_PAGE_SIZE) return rows;
    from += AGGREGATE_PAGE_SIZE;
  }
}

export interface AdminEventData {
  [key: string]: unknown;
  id: string;
  title: string;
  description: string;
  date: string;
  location: string;
  location_id?: string;
  organizer_profile_id: string;
  category: string;
  image_url?: string;
  max_participants?: number;
  current_participants: number;
  status: "upcoming" | "ongoing" | "completed" | "cancelled";
  created_at: string;
  updated_at: string;
  latitude?: number | null;
  longitude?: number | null;
  coordinate_source?: "exact" | "geocoded" | "approximate" | null;
  organizer_name?: string;
  organizer_avatar?: string;
  participant_count?: number;
}

export interface EventsStats {
  total: number;
  upcoming: number;
  ongoing: number;
  completed: number;
  cancelled: number;
}

export interface EventsListResult {
  data: AdminEventData[];
  total: number;
  page: number;
  totalPages: number;
}

type EventRow = Tables<"events">;
type EventParticipantRow = Tables<"event_participants">;
type EventStatusRow = Pick<EventRow, "status">;
type OrganizerSummaryRow = {
  name?: string | null;
  avatar_url?: string | null;
};
type EventListRow = EventRow & {
  organizer?: OrganizerSummaryRow | null;
};
type EventParticipantViewRow = Pick<EventParticipantRow, "profile_id"> & {
  profiles?: {
    id?: string | null;
    name?: string | null;
    avatar_url?: string | null;
  } | null;
};

function mapAdminEvent(row: EventRow, organizer?: OrganizerSummaryRow | null): AdminEventData {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    date: row.date,
    location: row.location ?? "",
    location_id: row.location_id ?? undefined,
    organizer_profile_id: row.organizer_profile_id,
    category: row.category ?? "",
    image_url: row.image_url ?? undefined,
    max_participants: row.max_participants ?? undefined,
    current_participants: row.current_participants,
    status: row.status as AdminEventData["status"],
    created_at: row.created_at,
    updated_at: row.updated_at,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    coordinate_source: row.coordinate_source as AdminEventData["coordinate_source"],
    organizer_name: organizer?.name ?? undefined,
    organizer_avatar: organizer?.avatar_url ?? undefined,
  };
}

class AdminEventsServiceClass {
  private readonly db = adminEventsDb;

  async getStats(): Promise<EventsStats> {
    try {
      const rows = await fetchAllEventRows<EventStatusRow>(() =>
        this.db
          .from<EventStatusRow>("events")
          .select("status")
          .order("id", { ascending: true }),
      );
      if (!rows) {
        throw new Error("AdminEventsService.getStats: falha ao ler os eventos");
      }
      return {
        total: rows.length,
        upcoming: rows.filter((event) => event.status === "upcoming").length,
        ongoing: rows.filter((event) => event.status === "ongoing").length,
        completed: rows.filter((event) => event.status === "completed").length,
        cancelled: rows.filter((event) => event.status === "cancelled").length,
      };
    } catch (error) {
      logger.error("Error in getStats:", error);
      throw error;
    }
  }

  async getAllEvents(options: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    category?: string;
  }): Promise<EventsListResult> {
    try {
      // Onda 297B: pagina/limite presentes precisam ser inteiros
      // validos — `||` resgatava 0/NaN em silencio e negativo/fracao
      // montava range invalido; limite acima do teto do PostgREST
      // (1000) truncava a pagina com totalPages calculado sobre o
      // limite pedido, escondendo linhas.
      const page = options.page ?? 1;
      const limit = options.limit ?? 20;
      if (!Number.isInteger(page) || page < 1) {
        throw new Error("AdminEventsService.getAllEvents: pagina invalida");
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
        throw new Error("AdminEventsService.getAllEvents: limite invalido");
      }
      const offset = (page - 1) * limit;

      // Status fora do dominio nao e "nenhum evento": e filtro
      // invalido, e a lista vazia afirmaria ausencia falsa.
      const status = options.status?.trim();
      if (
        status &&
        !["upcoming", "ongoing", "completed", "cancelled"].includes(status)
      ) {
        throw new Error("AdminEventsService.getAllEvents: status invalido");
      }

      // Busca presente sem nenhum caractere pesquisavel (ex.: ";--",
      // "%") saneia para padrao nulo. Sem este corte a consulta saia
      // SEM filtro e o admin via a lista inteira como se fosse o
      // resultado da busca — podendo cancelar/excluir o evento
      // errado. Termo impesquisavel nao casa titulo nenhum: vazio
      // honesto, sem consultar.
      const search = options.search?.trim();
      const searchPattern = search ? buildSafeILikePattern(search) : null;
      if (search && !searchPattern) {
        return { data: [], total: 0, page, totalPages: 0 };
      }

      let query = this.db.from<EventListRow>("events").select(
        `
        *,
        organizer:profiles!organizer_profile_id (
          id,
          name,
          avatar_url
        ),
        locations(name, slug)
        `,
        { count: "exact" },
      );

      if (status) {
        query = query.eq("status", status);
      }

      const category = options.category?.trim();
      if (category) {
        query = query.eq("category", category);
      }

      if (searchPattern) {
        query = query.ilike("title", searchPattern);
      }

      query = query.order("date", { ascending: true }).range(offset, offset + limit - 1);

      const { data, error, count } = await query;
      if (error) {
        logger.error("Error fetching events:", error);
        throw error;
      }

      // count exato foi pedido: ausente nao e total zero — com
      // linhas na pagina, `count || 0` afirmava "Total: 0".
      if (count === null || count === undefined) {
        throw new Error(
          "AdminEventsService.getAllEvents: total nao retornado pelo servidor",
        );
      }

      const rows = (data || []) as EventListRow[];
      const events = rows.map((row) => mapAdminEvent(row, row.organizer));

      return {
        data: events,
        total: count,
        page,
        totalPages: Math.ceil(count / limit),
      };
    } catch (error) {
      logger.error("Error in getAllEvents:", error);
      throw error;
    }
  }

  async getEventById(id: string): Promise<AdminEventData | null> {
    try {
      const { data: event, error } = await this.db
        .from<EventRow>("events")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        logger.error("Error fetching event by id:", error);
        throw error;
      }
      if (!event) return null;

      // Erro ao ler o organizador nao e "sem organizador": o erro
      // era descartado e o detalhe exibia "-" como ausencia.
      // maybeSingle: ausencia real segue null, falha lanca.
      const { data: organizer, error: organizerError } = await this.db
        .from<OrganizerSummaryRow>("profiles")
        .select("name, avatar_url")
        .eq("id", event.organizer_profile_id)
        .maybeSingle();
      if (organizerError) {
        logger.error("Error fetching event organizer:", organizerError);
        throw organizerError;
      }

      return mapAdminEvent(event as EventRow, organizer as OrganizerSummaryRow | null);
    } catch (error) {
      logger.error("Error in getEventById:", error);
      throw error;
    }
  }

  async updateEvent(id: string, updates: Partial<AdminEventData>): Promise<AdminEventData | null> {
    try {
      const {
        organizer_name,
        organizer_avatar,
        participant_count,
        current_participants,
        created_at,
        updated_at,
        ...safeUpdates
      } = updates;

      const payload: Record<string, unknown> = { ...safeUpdates };
      const { data: updated, error } = await this.db
        .from<EventRow>("events")
        .update(payload)
        .eq("id", id)
        .select("*")
        .single();

      if (error) {
        logger.error("Error updating event:", error);
        throw error;
      }

      return mapAdminEvent(updated as EventRow);
    } catch (error) {
      logger.error("Error in updateEvent:", error);
      throw error;
    }
  }

  async deleteEvent(id: string): Promise<boolean> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await this.db.from<EventRow>("events").delete().eq("id", id).select("id");
      if (error) {
        logger.error("Error deleting event:", error);
        throw error;
      }
      if (!Array.isArray(data) || data.length === 0) throw new Error("Evento nao encontrado ou sem permissao para excluir.");
      return true;
    } catch (error) {
      logger.error("Error in deleteEvent:", error);
      throw error;
    }
  }

  async cancelEvent(id: string): Promise<boolean> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await this.db
        .from<EventRow>("events")
        .update({ status: "cancelled" })
        .eq("id", id)
        .select("id");
      if (error) {
        logger.error("Error cancelling event:", error);
        throw error;
      }
      if (!Array.isArray(data) || data.length === 0) throw new Error("Evento nao encontrado ou sem permissao para cancelar.");
      return true;
    } catch (error) {
      logger.error("Error in cancelEvent:", error);
      throw error;
    }
  }

  async markAsCompleted(id: string): Promise<boolean> {
    try {
      // Sem .select(), RLS filtrando a linha devolve error=null e nada muda — sucesso falso.
      const { data, error } = await this.db
        .from<EventRow>("events")
        .update({ status: "completed" })
        .eq("id", id)
        .select("id");
      if (error) {
        logger.error("Error marking event as completed:", error);
        throw error;
      }
      if (!Array.isArray(data) || data.length === 0) throw new Error("Evento nao encontrado ou sem permissao para concluir.");
      return true;
    } catch (error) {
      logger.error("Error in markAsCompleted:", error);
      throw error;
    }
  }

  async getEventParticipants(eventId: string): Promise<EventParticipantViewRow[]> {
    try {
      const rows = await fetchAllEventRows<EventParticipantViewRow>(() =>
        this.db
          .from<EventParticipantViewRow>("event_participants")
          .select(
            `
          profile_id,
          profiles(id, name, avatar_url)
        `,
          )
          .eq("event_id", eventId)
          .order("profile_id", { ascending: true }),
      );

      if (!rows) {
        throw new Error(
          "AdminEventsService.getEventParticipants: falha ao ler os participantes",
        );
      }

      return rows;
    } catch (error) {
      logger.error("Error in getEventParticipants:", error);
      throw error;
    }
  }

  async removeParticipant(eventId: string, profileId: string): Promise<boolean> {
    try {
      await eventMutationService.leaveEvent(eventId, profileId);
      return true;
    } catch (error) {
      logger.error("Error in removeParticipant:", error);
      throw error;
    }
  }
}

export const adminEventsService = new AdminEventsServiceClass();
