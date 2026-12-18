import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type AnalyticsRideBaseRow = Pick<
  Tables<"ride_requests">,
  | "status"
  | "created_at"
  | "updated_at"
  | "completed_at"
  | "cancelled_at"
  | "final_price"
  | "driver_profile_id"
>;

/**
 * `actual_fare` is consumed by the G73/G74 SQL read models but is not present in
 * the last generated TypeScript snapshot. Keep the mismatch explicit here until
 * remote schema introspection/type generation is healthy again.
 */
export type AdminMobilityAnalyticsRide = AnalyticsRideBaseRow & {
  actual_fare: number | null;
};

type AnalyticsRideTableClient = PromiseLike<{
  data: AdminMobilityAnalyticsRide[] | null;
  error: ErrorLike;
}> & {
  select(columns: string): AnalyticsRideTableClient;
  or(filters: string): AnalyticsRideTableClient;
  order(column: string, options?: { ascending: boolean }): AnalyticsRideTableClient;
  range(from: number, to: number): AnalyticsRideTableClient;
};

type AnalyticsRideDbClient = {
  from(table: "ride_requests"): AnalyticsRideTableClient;
};

const analyticsRideDb = supabase as unknown as AnalyticsRideDbClient;

function assertValidStartIso(startIso: string): void {
  if (!Number.isFinite(Date.parse(startIso))) {
    throw new Error("Invalid analytics window start timestamp");
  }
}

/**
 * Interim row reader for admin mobility analytics while G104 remains pending.
 *
 * The selected period has two independent clocks:
 * - rides created in the period use created_at;
 * - closed rides resolved in the period use completed_at/cancelled_at, with
 *   updated_at as the legacy read-model fallback used by G103.
 *
 * The OR therefore keeps rows that can affect either calculation without
 * downloading the entire ride_requests history. No route, address, passenger
 * identity, notes, metadata, custody payload, or operational presence is read.
 *
 * G104 will replace this implementation with the aggregated admin RPC while
 * preserving this service as the frontend boundary.
 */
export class AdminMobilityAnalyticsReadService {
  static async listWindowRides(startIso: string): Promise<AdminMobilityAnalyticsRide[]> {
    assertValidStartIso(startIso);

    try {
      // Onda 299B: pagina ate esgotar (ordem estavel por id) — sem range
      // o teto PostgREST de 1000 truncava a janela e os numeros do
      // analytics eram calculados sobre um subconjunto arbitrario.
      // Payload null sem erro lanca, nunca vira janela vazia.
      const rows: AdminMobilityAnalyticsRide[] = [];
      const PAGE_SIZE = 1000;
      for (let page = 0; ; page += 1) {
        const from = page * PAGE_SIZE;
        const { data, error } = await analyticsRideDb
          .from("ride_requests")
          .select(
            "status, created_at, updated_at, completed_at, cancelled_at, final_price, actual_fare, driver_profile_id",
          )
          .or(
            `created_at.gte.${startIso},completed_at.gte.${startIso},cancelled_at.gte.${startIso},updated_at.gte.${startIso}`,
          )
          .order("id", { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (error) throw error;
        if (!data) {
          throw new Error(
            "AdminMobilityAnalyticsReadService.listWindowRides: payload nulo sem erro do servidor",
          );
        }
        rows.push(...data);
        if (data.length < PAGE_SIZE) break;
      }
      return rows.map((row) => ({
        ...row,
        final_price: parseFareMoney(row.final_price),
        actual_fare: parseFareMoney(row.actual_fare),
      }));
    } catch (error) {
      logger.error("AdminMobilityAnalyticsReadService.listWindowRides", error as Error, {
        startIso,
      });
      throw error;
    }
  }
}
