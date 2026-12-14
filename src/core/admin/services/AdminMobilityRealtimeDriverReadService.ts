import { supabase } from "@/integrations/supabase";
import type { Tables } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { isDevAuthBypassEnabled } from "@/core/session/dev/devAuthBypass";
import {
  buildDevAdminOnlineDriverDirectory,
  buildDevAdminRealtimeDriverMetricRows,
} from "@/core/admin/dev/devAdminMobilityMocks";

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

const REALTIME_DRIVER_PAGE_SIZE = 1000;

type RealtimeDriverDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const realtimeDriverDb = supabase as unknown as RealtimeDriverDbClient;

export type AdminMobilityRealtimeDriverMetricRow = Pick<
  Tables<"driver_data">,
  "rating" | "is_verified"
>;

type DriverIdentityRelation = {
  name: string | null;
  display_name: string | null;
  avatar_url: string | null;
};

type DriverOnlineDirectoryDbRow = Pick<
  Tables<"driver_data">,
  "profile_id" | "rating" | "total_rides" | "vehicle_model" | "vehicle_plate"
> & {
  profiles:
    | DriverIdentityRelation
    | readonly DriverIdentityRelation[]
    | null;
};

export type AdminMobilityRealtimeOnlineDriverRow = {
  profile_id: string;
  name: string;
  avatar_url: string | null;
  rating: number;
  total_rides: number;
  vehicle_model: string | null;
  vehicle_plate: string | null;
};

function normalizeIdentity(
  value: DriverOnlineDirectoryDbRow["profiles"],
): DriverIdentityRelation | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value as DriverIdentityRelation | null;
}

/**
 * Realtime driver read boundary.
 *
 * Global/all-time metrics need only rating + verification. Identity, avatar and
 * vehicle data are loaded only for profile IDs that are currently online.
 * Presence itself remains exclusively owned by driver_availability.
 *
 * The metric read is exhausted page by page (stable order by profile_id):
 * a single PostgREST request silently caps at 1000 rows, which would turn
 * driver totals and the verification rate into numbers about an arbitrary
 * subset. An error on any page aborts the read — no partial set is ever
 * returned as if it were the whole set.
 *
 * The online directory read is exhausted the same way: the ID set comes
 * from presence, and past 1000 simultaneously online drivers a single
 * `.in(...)` request would silently drop the excess from the realtime
 * panel — the drivers who most need an identity on screen.
 */
export class AdminMobilityRealtimeDriverReadService {
  static async listMetricRows(): Promise<AdminMobilityRealtimeDriverMetricRow[]> {
    // DEV vitrine (dev-admin-mobilidade): fixtures sob o gate.
    if (isDevAuthBypassEnabled()) return buildDevAdminRealtimeDriverMetricRows();
    try {
      const rows: AdminMobilityRealtimeDriverMetricRow[] = [];

      for (let from = 0; ; from += REALTIME_DRIVER_PAGE_SIZE) {
        const { data, error } = await realtimeDriverDb
          .from<AdminMobilityRealtimeDriverMetricRow>("driver_data")
          .select("rating, is_verified")
          .order("profile_id", { ascending: true })
          .range(from, from + REALTIME_DRIVER_PAGE_SIZE - 1);

        if (error) throw error;

        const page = data ?? [];
        rows.push(...page);
        if (page.length < REALTIME_DRIVER_PAGE_SIZE) break;
      }

      return rows;
    } catch (error) {
      logger.error("AdminMobilityRealtimeDriverReadService.listMetricRows", error as Error);
      throw error;
    }
  }

  static async listOnlineDirectory(
    profileIds: readonly string[],
  ): Promise<AdminMobilityRealtimeOnlineDriverRow[]> {
    if (profileIds.length === 0) return [];
    // DEV vitrine (dev-admin-mobilidade): fixtures sob o gate.
    if (isDevAuthBypassEnabled()) return buildDevAdminOnlineDriverDirectory(profileIds);

    try {
      const rows: DriverOnlineDirectoryDbRow[] = [];

      for (let from = 0; ; from += REALTIME_DRIVER_PAGE_SIZE) {
        const { data, error } = await realtimeDriverDb
          .from<DriverOnlineDirectoryDbRow>("driver_data")
          .select(
            "profile_id, rating, total_rides, vehicle_model, vehicle_plate, profiles!inner(name, display_name, avatar_url)",
          )
          .in("profile_id", profileIds)
          .order("profile_id", { ascending: true })
          .range(from, from + REALTIME_DRIVER_PAGE_SIZE - 1);

        if (error) throw error;

        const page = data ?? [];
        rows.push(...page);
        if (page.length < REALTIME_DRIVER_PAGE_SIZE) break;
      }

      return rows.map((row) => {
        const profile = normalizeIdentity(row.profiles);
        return {
          profile_id: row.profile_id,
          name: profile?.display_name ?? profile?.name ?? "Motorista",
          avatar_url: profile?.avatar_url ?? null,
          rating: row.rating ?? 0,
          total_rides: row.total_rides ?? 0,
          vehicle_model: row.vehicle_model ?? null,
          vehicle_plate: row.vehicle_plate ?? null,
        };
      });
    } catch (error) {
      logger.error("AdminMobilityRealtimeDriverReadService.listOnlineDirectory", error as Error, {
        profileCount: profileIds.length,
      });
      throw error;
    }
  }
}
