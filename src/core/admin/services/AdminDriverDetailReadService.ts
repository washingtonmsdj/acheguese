import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import { AdminDriverPresenceReadService } from "./AdminDriverPresenceReadService";
import {
  normalizeAdminDriverDetail,
  type AdminDriverDetail,
  type AdminDriverDetailRow,
} from "./adminDriverDetailState";

export type { AdminDriverDetail } from "./adminDriverDetailState";

type QueryError = { message?: string | null; code?: string | null } | null;

type QuerySingleResult<TRow> = {
  data: TRow | null;
  error: QueryError;
};

type QueryBuilder<TRow> = {
  select(columns?: string): QueryBuilder<TRow>;
  eq(column: string, value: unknown): QueryBuilder<TRow>;
  maybeSingle(): Promise<QuerySingleResult<TRow>>;
};

type DriverDetailDbClient = {
  from<TRow = Record<string, unknown>>(table: string): QueryBuilder<TRow>;
};

const driverDetailDb = supabase as unknown as DriverDetailDbClient;

const DRIVER_DETAIL_SELECT = [
  "profile_id",
  "license_number",
  "license_category",
  "license_expiry",
  "license_state",
  "vehicle_type",
  "vehicle_plate",
  "vehicle_model",
  "vehicle_year",
  "vehicle_color",
  "documents_verified",
  "documents_verified_at",
  "background_check_status",
  "background_check_date",
  "rating",
  "total_rides",
  "total_rides_completed",
  "total_rides_cancelled",
  "acceptance_rate",
  "cancellation_rate",
  "can_do_rides",
  "can_do_delivery",
  "created_at",
  "updated_at",
].join(",");

/**
 * Read model for the Admin driver detail screen.
 *
 * Registration, verification and aggregate ride counters remain sourced from
 * `driver_data`. Operational presence and live location are overlaid only from
 * `driver_availability`; this service deliberately never selects the retired
 * presence mirror fields from `driver_data`.
 */
export class AdminDriverDetailReadService {
  static async get(profileId: string): Promise<AdminDriverDetail | null> {
    if (!profileId.trim()) {
      throw new Error("Perfil do motorista é obrigatório.");
    }
    try {
      const [{ data, error }, presenceRows] = await Promise.all([
        driverDetailDb
          .from<AdminDriverDetailRow>("driver_data")
          .select(DRIVER_DETAIL_SELECT)
          .eq("profile_id", profileId)
          .maybeSingle(),
        AdminDriverPresenceReadService.list([profileId]),
      ]);

      if (error) throw error;
      if (!data) return null;

      return normalizeAdminDriverDetail(profileId, data, presenceRows);
    } catch (error) {
      logger.error("AdminDriverDetailReadService.get", error as Error, { profileId });
      throw error;
    }
  }
}
