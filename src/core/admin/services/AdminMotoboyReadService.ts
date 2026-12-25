import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";

type RideRequestRow = Tables<"ride_requests">;

export type AdminMotoboyDelivery = Pick<
  RideRequestRow,
  | "id"
  | "status"
  | "source_type"
  | "source_id"
  | "recipient_name"
  | "package_size"
  | "suggested_price"
  | "created_at"
  | "updated_at"
  | "driver_profile_id"
  | "pickup_location_id"
  | "delivery_notes"
  | "failed_delivery_reason"
>;

export type AdminMotoboyStatsRow = Pick<
  RideRequestRow,
  "status" | "created_at" | "driver_profile_id"
>;

const STATS_PAGE_SIZE = 1000;

const DELIVERY_SELECT = [
  "id",
  "status",
  "source_type",
  "source_id",
  "recipient_name",
  "package_size",
  "suggested_price",
  "created_at",
  "updated_at",
  "driver_profile_id",
  "pickup_location_id",
  "delivery_notes",
  "failed_delivery_reason",
].join(", ");

// Payload ausente sem erro nao e prova de vazio: `data: null` nao
// vira [] nem `count: null` vira 0 — o painel afirmaria "nenhuma
// entrega" sem prova. Vazio provado ([], 0) continua vazio; payload
// ausente lanca, como o erro explicito (erro != vazio).
function requireRows<T>(data: T[] | null, method: string): T[] {
  if (!Array.isArray(data)) {
    throw new Error(
      `AdminMotoboyReadService.${method}: resposta sem payload de linhas`,
    );
  }
  return data;
}

function requireCount(count: number | null, method: string): number {
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
    throw new Error(
      `AdminMotoboyReadService.${method}: resposta sem contagem valida`,
    );
  }
  return count;
}

/**
 * Admin-only read boundary for motoboy operational screens and aggregates.
 *
 * Commands remain owned by RideOperationalService/MobilityRpcService. This
 * service owns only bounded admin reads over the motoboy projection.
 */
export class AdminMotoboyReadService {
  static async listDeliveries(filters: {
    status?: string;
    sourceType?: string;
    limit?: number;
  }): Promise<AdminMotoboyDelivery[]> {
    try {
      let query = supabase
        .from("ride_requests")
        .select(DELIVERY_SELECT)
        .eq("ride_mode", "motoboy")
        .order("created_at", { ascending: false })
        .limit(filters.limit ?? 200);

      if (filters.status && filters.status !== "all") {
        query = query.eq("status", filters.status);
      }
      if (filters.sourceType && filters.sourceType !== "all") {
        query = query.eq("source_type", filters.sourceType);
      }

      const { data, error } = await query;
      if (error) throw error;
      return requireRows(
        data as unknown as AdminMotoboyDelivery[] | null,
        "listDeliveries",
      ).map(
        (row) => ({
          ...row,
          suggested_price: parseFareMoney(row.suggested_price),
        }),
      );
    } catch (error) {
      logger.error("AdminMotoboyReadService.listDeliveries", error as Error, {
        status: filters.status ?? null,
        sourceType: filters.sourceType ?? null,
      });
      throw error;
    }
  }

  static async listStatsRows(): Promise<AdminMotoboyStatsRow[]> {
    try {
      // Pagina ate esgotar: uma consulta unica e cortada pelo
      // PostgREST em 1000 linhas e os cartoes de estatistica da
      // tela sao derivados destas linhas — janela parcial viraria
      // numero errado em silencio (familia das ondas admin 18/19).
      const rows: AdminMotoboyStatsRow[] = [];
      for (let from = 0; ; from += STATS_PAGE_SIZE) {
        const { data, error } = await supabase
          .from("ride_requests")
          .select("status, created_at, driver_profile_id")
          .eq("ride_mode", "motoboy")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, from + STATS_PAGE_SIZE - 1);

        if (error) throw error;
        const page = requireRows(
          data as AdminMotoboyStatsRow[] | null,
          "listStatsRows",
        );
        rows.push(...page);
        if (page.length < STATS_PAGE_SIZE) break;
      }
      return rows;
    } catch (error) {
      logger.error("AdminMotoboyReadService.listStatsRows", error as Error);
      throw error;
    }
  }

  static async countDeliveredBySource(
    sourceType: string,
    sourceId: string,
  ): Promise<number> {
    try {
      const { count, error } = await supabase
        .from("ride_requests")
        .select("id", { count: "exact", head: true })
        .eq("ride_mode", "motoboy")
        .eq("source_type", sourceType)
        .eq("source_id", sourceId)
        .eq("status", "delivered");

      if (error) throw error;
      return requireCount(count, "countDeliveredBySource");
    } catch (error) {
      logger.error("AdminMotoboyReadService.countDeliveredBySource", error as Error, {
        sourceType,
        sourceId,
      });
      throw error;
    }
  }

  static async countDeliveredTotal(): Promise<number> {
    try {
      const { count, error } = await supabase
        .from("ride_requests")
        .select("id", { count: "exact", head: true })
        .eq("ride_mode", "motoboy")
        .eq("status", "delivered");

      if (error) throw error;
      return requireCount(count, "countDeliveredTotal");
    } catch (error) {
      logger.error("AdminMotoboyReadService.countDeliveredTotal", error as Error);
      throw error;
    }
  }
}
