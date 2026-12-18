import { supabase } from "@/integrations/supabase";
import { logger } from "@/shared/utils/logger";
import {
  AdminDriverPresenceReadService,
  type AdminDriverPresenceRow,
} from "./AdminDriverPresenceReadService";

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

interface DriverRegistrationAndStatsRow {
  profile_id: string;
  license_number: string | null;
  license_category: string | null;
  license_expiry: string | null;
  license_state: string | null;
  vehicle_type: string | null;
  vehicle_plate: string | null;
  vehicle_model: string | null;
  vehicle_year: number | null;
  vehicle_color: string | null;
  documents_verified: boolean | null;
  documents_verified_at: string | null;
  background_check_status: string | null;
  background_check_date: string | null;
  rating: number | null;
  total_rides: number | null;
  total_rides_completed: number | null;
  total_rides_cancelled: number | null;
  acceptance_rate: number | null;
  cancellation_rate: number | null;
  can_do_rides: boolean | null;
  can_do_delivery: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface AdminDriverDetail extends DriverRegistrationAndStatsRow {
  is_online: boolean;
  is_available: boolean;
  current_lat: number | null;
  current_lng: number | null;
  last_location_update: string | null;
  last_seen_at: string | null;
  active_ride_id: string | null;
  active_ride_mode: string | null;
}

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

// Identidade e contrato sao provados antes de afirmar qualquer campo:
// linha de outro profile_id nao vira CNH/placa/nota do motorista
// aberto, presenca de outro motorista nao e sobreposta, e valores fora
// do tipo (documents_verified "false", is_online "false", lat string)
// nao viram fato na tela. Fora do contrato lanca, como o erro
// explicito; ausencia provada (data null, presenca []) continua
// ausencia. Sem coercao e sem legado.
function invalid(field: string): Error {
  return new Error(
    `AdminDriverDetailReadService.get: campo ${field} fora do contrato`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireNullableString(row: Record<string, unknown>, field: string) {
  const value = row[field];
  if (value !== null && typeof value !== "string") throw invalid(field);
}

function requireNullableBoolean(row: Record<string, unknown>, field: string) {
  const value = row[field];
  if (value !== null && typeof value !== "boolean") throw invalid(field);
}

function requireNullableCount(row: Record<string, unknown>, field: string) {
  const value = row[field];
  if (
    value !== null &&
    (typeof value !== "number" || !Number.isInteger(value) || value < 0)
  ) {
    throw invalid(field);
  }
}

function requireNullableRate(
  row: Record<string, unknown>,
  field: string,
  max?: number,
) {
  const value = row[field];
  if (
    value !== null &&
    (typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0 ||
      (max !== undefined && value > max))
  ) {
    throw invalid(field);
  }
}

function requireDetailRow(
  data: unknown,
  profileId: string,
): DriverRegistrationAndStatsRow {
  if (!isRecord(data)) throw invalid("driver_data");
  if (data.profile_id !== profileId) throw invalid("profile_id");

  for (const field of [
    "license_number",
    "license_category",
    "license_expiry",
    "license_state",
    "vehicle_type",
    "vehicle_plate",
    "vehicle_model",
    "vehicle_color",
    "documents_verified_at",
    "background_check_status",
    "background_check_date",
  ]) {
    requireNullableString(data, field);
  }
  for (const field of ["documents_verified", "can_do_rides", "can_do_delivery"]) {
    requireNullableBoolean(data, field);
  }
  for (const field of [
    "total_rides",
    "total_rides_completed",
    "total_rides_cancelled",
  ]) {
    requireNullableCount(data, field);
  }
  requireNullableCount(data, "vehicle_year");
  requireNullableRate(data, "rating", 5);
  requireNullableRate(data, "acceptance_rate");
  requireNullableRate(data, "cancellation_rate");
  for (const field of ["created_at", "updated_at"]) {
    if (typeof data[field] !== "string" || !data[field]) throw invalid(field);
  }

  return data as unknown as DriverRegistrationAndStatsRow;
}

function requirePresence(
  presenceRows: unknown,
  profileId: string,
): AdminDriverPresenceRow | null {
  if (!Array.isArray(presenceRows)) throw invalid("presenca");
  if (presenceRows.length === 0) return null;
  if (presenceRows.length > 1) throw invalid("presenca duplicada");

  const row: unknown = presenceRows[0];
  if (!isRecord(row)) throw invalid("presenca");
  if (row.profile_id !== profileId) throw invalid("presenca.profile_id");
  for (const field of ["is_online", "is_available"]) {
    if (typeof row[field] !== "boolean") throw invalid(field);
  }
  const coordinates: Array<[string, number]> = [
    ["current_lat", 90],
    ["current_lng", 180],
  ];
  for (const [field, limit] of coordinates) {
    const value = row[field];
    if (
      value !== null &&
      (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > limit)
    ) {
      throw invalid(field);
    }
  }
  for (const field of [
    "last_location_update",
    "last_seen_at",
    "active_ride_id",
    "active_ride_mode",
  ]) {
    requireNullableString(row, field);
    if (row[field] === "") throw invalid(field);
  }

  return row as unknown as AdminDriverPresenceRow;
}

function emptyPresence(profileId: string): AdminDriverPresenceRow {
  return {
    profile_id: profileId,
    is_online: false,
    is_available: false,
    current_lat: null,
    current_lng: null,
    last_location_update: null,
    last_seen_at: null,
    active_ride_id: null,
    active_ride_mode: null,
  };
}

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
    if (typeof profileId !== "string" || !profileId.trim()) {
      throw invalid("profileId");
    }
    try {
      const [{ data, error }, presenceRows] = await Promise.all([
        driverDetailDb
          .from<DriverRegistrationAndStatsRow>("driver_data")
          .select(DRIVER_DETAIL_SELECT)
          .eq("profile_id", profileId)
          .maybeSingle(),
        AdminDriverPresenceReadService.list([profileId]),
      ]);

      if (error) throw error;
      if (data === null) return null;

      const row = requireDetailRow(data, profileId);
      const presence =
        requirePresence(presenceRows, profileId) ?? emptyPresence(profileId);
      return {
        ...row,
        is_online: presence.is_online,
        is_available: presence.is_available,
        current_lat: presence.current_lat,
        current_lng: presence.current_lng,
        last_location_update: presence.last_location_update,
        last_seen_at: presence.last_seen_at,
        active_ride_id: presence.active_ride_id,
        active_ride_mode: presence.active_ride_mode,
      };
    } catch (error) {
      logger.error("AdminDriverDetailReadService.get", error as Error, { profileId });
      throw error;
    }
  }
}
