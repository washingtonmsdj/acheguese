import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { isDevAuthBypassEnabled } from "@/core/session/dev/devAuthBypass";
import { buildDevAdminPresenceRows } from "@/core/admin/dev/devAdminMobilityMocks";

type ErrorLike = { message?: string | null; code?: string | null } | null;

type QueryPayload<TRow> = {
  data: TRow[] | null;
  error: ErrorLike;
};

type TableClient<TRow> = PromiseLike<QueryPayload<TRow>> & {
  select(columns?: string): TableClient<TRow>;
  eq(column: string, value: unknown): TableClient<TRow>;
  in(column: string, values: readonly unknown[]): TableClient<TRow>;
  order(column: string, options: { ascending: boolean }): TableClient<TRow>;
  range(from: number, to: number): TableClient<TRow>;
};

const PRESENCE_PAGE_SIZE = 1000;

type PresenceDbClient = {
  from<TRow = Record<string, unknown>>(table: string): TableClient<TRow>;
};

const presenceDb = supabase as unknown as PresenceDbClient;

export interface AdminDriverPresenceRow {
  profile_id: string;
  is_online: boolean;
  is_available: boolean;
  current_lat: number | null;
  current_lng: number | null;
  last_location_update: string | null;
  last_seen_at: string | null;
  active_ride_id: string | null;
  active_ride_mode: string | null;
}

/**
 * Admin read model for physical/operational driver presence.
 *
 * The source is exclusively `driver_availability`. Access remains governed by
 * the existing owner-or-admin SELECT policy; this service does not add grants,
 * bypass RLS or synthesize state from `driver_data`.
 *
 * Both reads are exhausted page by page (stable order by profile_id): a
 * single PostgREST request silently caps at 1000 rows, so past 1000
 * simultaneously online drivers the excess would vanish from presence
 * before any downstream read (directory, map, snapshots) could see it.
 * An error on any page aborts the read — no partial set is ever returned
 * as if it were the whole set.
 */
export class AdminDriverPresenceReadService {
  static async list(profileIds?: readonly string[]): Promise<AdminDriverPresenceRow[]> {
    if (profileIds && profileIds.length === 0) return [];
    // DEV vitrine (dev-admin-mobilidade): fixtures sob o gate.
    if (isDevAuthBypassEnabled()) {
      const rows = buildDevAdminPresenceRows();
      return profileIds
        ? rows.filter((row) => profileIds.includes(row.profile_id))
        : rows;
    }

    try {
      const rows: AdminDriverPresenceRow[] = [];

      for (let from = 0; ; from += PRESENCE_PAGE_SIZE) {
        let query = presenceDb
          .from<AdminDriverPresenceRow>("driver_availability")
          .select(
            "profile_id, is_online, is_available, current_lat, current_lng, last_location_update, last_seen_at, active_ride_id, active_ride_mode",
          );

        if (profileIds) {
          query = query.in("profile_id", profileIds);
        }

        const { data, error } = await query
          .order("profile_id", { ascending: true })
          .range(from, from + PRESENCE_PAGE_SIZE - 1);

        if (error) throw error;

        const page = data ?? [];
        rows.push(...page);
        if (page.length < PRESENCE_PAGE_SIZE) break;
      }

      return rows;
    } catch (error) {
      logger.error("AdminDriverPresenceReadService.list", error as Error, {
        profileCount: profileIds?.length ?? null,
      });
      throw error;
    }
  }

  static async listOnline(): Promise<AdminDriverPresenceRow[]> {
    // DEV vitrine (dev-admin-mobilidade): fixtures sob o gate.
    if (isDevAuthBypassEnabled()) {
      return buildDevAdminPresenceRows().filter((row) => row.is_online);
    }
    try {
      const rows: AdminDriverPresenceRow[] = [];

      for (let from = 0; ; from += PRESENCE_PAGE_SIZE) {
        const { data, error } = await presenceDb
          .from<AdminDriverPresenceRow>("driver_availability")
          .select(
            "profile_id, is_online, is_available, current_lat, current_lng, last_location_update, last_seen_at, active_ride_id, active_ride_mode",
          )
          .eq("is_online", true)
          .order("profile_id", { ascending: true })
          .range(from, from + PRESENCE_PAGE_SIZE - 1);

        if (error) throw error;

        const page = data ?? [];
        rows.push(...page);
        if (page.length < PRESENCE_PAGE_SIZE) break;
      }

      return rows;
    } catch (error) {
      logger.error("AdminDriverPresenceReadService.listOnline", error as Error);
      throw error;
    }
  }
}
