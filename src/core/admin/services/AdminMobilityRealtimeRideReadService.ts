import { QUERYABLE_OPEN_RIDE_STATUSES } from "@/core/mobility/core/RideLifecycleStatus";
import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { parseFareMoney } from "@/core/mobility/services/fareMoney";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns: string): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  order(column: string, options: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
};

const REALTIME_RIDE_PAGE_SIZE = 1000;

/**
 * Exhausts a ride read page by page. A single PostgREST request silently
 * caps at 1000 rows, so an unpaginated read turns all-time metrics (and
 * the open-ride panel) into numbers about an arbitrary subset. An error
 * on any page — or a payload without a row list — aborts the read: no
 * partial or unproven set is ever returned as if it were the whole set,
 * and a null payload is never affirmed as "no rides".
 */
async function fetchAllRideRows<TRow>(
  label: string,
  buildPage: (from: number, to: number) => PromiseLike<QueryPayload<TRow>>,
): Promise<TRow[]> {
  const rows: TRow[] = [];

  for (let from = 0; ; from += REALTIME_RIDE_PAGE_SIZE) {
    const { data, error } = await buildPage(
      from,
      from + REALTIME_RIDE_PAGE_SIZE - 1,
    );

    if (error) throw error;
    if (!Array.isArray(data)) {
      throw new Error(`${label}: payload sem lista de corridas`);
    }

    rows.push(...data);
    if (data.length < REALTIME_RIDE_PAGE_SIZE) break;
  }

  return rows;
}

type RealtimeRideDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const realtimeRideDb = supabase as unknown as RealtimeRideDbClient;

type RealtimeMetricBaseRow = Pick<
  Tables<"ride_requests">,
  | "status"
  | "created_at"
  | "updated_at"
  | "completed_at"
  | "cancelled_at"
  | "final_price"
  | "driver_assigned_at"
  | "driver_accepted_at"
>;

/**
 * G73/G74 SQL references `actual_fare`, but the last generated TS schema snapshot
 * predates that column. Keep the mismatch explicit until remote introspection can
 * regenerate types.
 */
export type AdminMobilityRealtimeMetricRide = RealtimeMetricBaseRow & {
  actual_fare: number | null;
};

export type AdminMobilityRealtimeOpenRide = Pick<
  Tables<"ride_requests">,
  | "id"
  | "status"
  | "passenger_profile_id"
  | "driver_profile_id"
  | "origin"
  | "destination"
  | "created_at"
  | "final_price"
  | "suggested_price"
>;

/**
 * Realtime admin read boundary.
 *
 * Historical metric rows are deliberately identity/route-free. PII-like profile
 * links and route labels are read only for currently open rides because the UI
 * renders those rows. This preserves all-time metrics without carrying active-ride
 * display fields across the full history.
 *
 * Both reads are exhausted page by page in stable key order (see
 * fetchAllRideRows): past 1000 rows a single request would silently
 * truncate the history/open set the panel affirms as total.
 */
export class AdminMobilityRealtimeRideReadService {
  static async listMetricRows(): Promise<AdminMobilityRealtimeMetricRide[]> {
    try {
      // Ordem estável pela chave única sem projetá-la: as linhas de
      // métrica seguem sem identidade/rota (ver doc da classe).
      const data = await fetchAllRideRows(
        "AdminMobilityRealtimeRideReadService.listMetricRows",
        (from, to) =>
          realtimeRideDb
            .from<AdminMobilityRealtimeMetricRide>("ride_requests")
            .select(
              "status, created_at, updated_at, completed_at, cancelled_at, final_price, actual_fare, driver_assigned_at, driver_accepted_at",
            )
            .order("id", { ascending: true })
            .range(from, to),
      );

      // Fare inválido vira ausência na fronteira (SSOT fareMoney).
      return data.map((row) => ({
        ...row,
        final_price: parseFareMoney(row.final_price),
        actual_fare: parseFareMoney(row.actual_fare),
      }));
    } catch (error) {
      logger.error("AdminMobilityRealtimeRideReadService.listMetricRows", error as Error);
      throw error;
    }
  }

  static async listOpenRideRows(): Promise<AdminMobilityRealtimeOpenRide[]> {
    try {
      const data = await fetchAllRideRows(
        "AdminMobilityRealtimeRideReadService.listOpenRideRows",
        (from, to) =>
          realtimeRideDb
            .from<AdminMobilityRealtimeOpenRide>("ride_requests")
            .select(
              "id, status, passenger_profile_id, driver_profile_id, origin, destination, created_at, final_price, suggested_price",
            )
            .in("status", QUERYABLE_OPEN_RIDE_STATUSES)
            .order("id", { ascending: true })
            .range(from, to),
      );

      return data.map((row) => ({
        ...row,
        final_price: parseFareMoney(row.final_price),
        suggested_price: parseFareMoney(row.suggested_price),
      }));
    } catch (error) {
      logger.error("AdminMobilityRealtimeRideReadService.listOpenRideRows", error as Error);
      throw error;
    }
  }
}
