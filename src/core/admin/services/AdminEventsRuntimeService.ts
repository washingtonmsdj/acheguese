import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";

export interface AdminEventData {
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
}

/**
 * Onda 299B: metricas de eventos do dashboard admin nao afirmam
 * zero/vazio falso. `count || 0` transformava total exato ausente
 * em "0 eventos" (e tendencia calculada sobre zero inventado);
 * `data ?? []` transformava resposta sem linhas em "nenhum
 * evento"; periodo invalido/invertido devolvia 0/[] como se a
 * janela estivesse vazia; limite cru (NaN/negativo/fracao/acima
 * do teto do PostgREST) montava consulta quebrada ou truncada em
 * silencio; `created_at` invalido era empurrado cru e o grafico
 * de atividade o descartava sem sinal. Erro/ausencia de dado
 * lanca; zero/vazio so quando a consulta responde assim.
 */
function assertExactCount(count: number | null, method: string): number {
  if (count === null || !Number.isInteger(count) || count < 0) {
    throw new Error(
      `adminEventsRuntimeService.${method}: total nao retornado pelo servidor`,
    );
  }
  return count;
}

function assertPeriod(
  startDate: Date,
  endDate: Date,
  method: string,
): { startIso: string; endIso: string } {
  const startMs = startDate instanceof Date ? startDate.getTime() : Number.NaN;
  const endMs = endDate instanceof Date ? endDate.getTime() : Number.NaN;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
    throw new Error(`adminEventsRuntimeService.${method}: periodo invalido`);
  }
  return { startIso: startDate.toISOString(), endIso: endDate.toISOString() };
}

class AdminEventsRuntimeService {
  async getTotalEventsCount(): Promise<number> {
    const { count, error } = await supabase
      .from("events")
      .select("*", { count: "exact", head: true });

    if (error) {
      logger.error("adminEventsRuntimeService.getTotalEventsCount", error);
      throw error;
    }

    return assertExactCount(count, "getTotalEventsCount");
  }

  async getEventsCreatedInPeriod(startDate: Date, endDate: Date): Promise<number> {
    const { startIso, endIso } = assertPeriod(
      startDate,
      endDate,
      "getEventsCreatedInPeriod",
    );
    const { count, error } = await supabase
      .from("events")
      .select("*", { count: "exact", head: true })
      .gte("created_at", startIso)
      .lt("created_at", endIso);

    if (error) {
      logger.error("adminEventsRuntimeService.getEventsCreatedInPeriod", error);
      throw error;
    }

    return assertExactCount(count, "getEventsCreatedInPeriod");
  }

  /**
   * Timestamps de eventos criados no período.
   * Fonte do gráfico de atividade do dashboard admin (onda 6b):
   * devolve os created_at da janela [startDate, endDate),
   * paginando até esgotar — sem o teto silencioso do
   * getRecentEvents(10).
   */
  async getEventsCreatedAtInPeriod(startDate: Date, endDate: Date): Promise<string[]> {
    const { startIso, endIso } = assertPeriod(
      startDate,
      endDate,
      "getEventsCreatedAtInPeriod",
    );
    const pageSize = 1000;
    const createdAt: string[] = [];

    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from("events")
        .select("created_at")
        .gte("created_at", startIso)
        .lt("created_at", endIso)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        logger.error("adminEventsRuntimeService.getEventsCreatedAtInPeriod", error);
        throw error;
      }

      if (!data) {
        throw new Error(
          "adminEventsRuntimeService.getEventsCreatedAtInPeriod: linhas nao retornadas pelo servidor",
        );
      }

      const page = data as Array<{ created_at: string }>;
      page.forEach((row) => {
        if (
          typeof row.created_at !== "string" ||
          !Number.isFinite(Date.parse(row.created_at))
        ) {
          throw new Error(
            "adminEventsRuntimeService.getEventsCreatedAtInPeriod: created_at invalido retornado pelo servidor",
          );
        }
        createdAt.push(row.created_at);
      });
      if (page.length < pageSize) break;
    }

    return createdAt;
  }

  async getRecentEvents(limit = 10): Promise<AdminEventData[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
      throw new Error("adminEventsRuntimeService.getRecentEvents: limite invalido");
    }
    const { data, error } = await supabase
      .from("events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      logger.error("adminEventsRuntimeService.getRecentEvents", error);
      throw error;
    }

    if (!data) {
      throw new Error(
        "adminEventsRuntimeService.getRecentEvents: linhas nao retornadas pelo servidor",
      );
    }

    return data as AdminEventData[];
  }
}

export const adminEventsRuntimeService = new AdminEventsRuntimeService();
